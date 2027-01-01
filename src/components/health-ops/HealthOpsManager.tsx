"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ClipboardList, Copy, Cpu, FileSpreadsheet, FlaskConical,
  Glasses, HeartPulse, MessageCircle, Package, Pill, Plus, Printer, Search, ShieldCheck,
  ShoppingCart, Snowflake, Sparkles, Stethoscope, Trash2, UserCheck, Users,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, inputCls } from "@/components/ui/ui";
import { HealthPrintAndPatientPanel } from "./HealthPrintAndPatientPanel";
import { IntegratedClinicEmrTab } from "./IntegratedClinicEmrTab";
import { DoctorCommissionsSettlementPanel } from "./DoctorCommissionsSettlementPanel";
import {
  ClinicCalendarAndFormsPanel,
  LabResultsAndBarcodePanel,
  MedicalSuppliesProPanel,
  OpticalWorkshopPanel,
  PatientTimelinePanel,
  PharmacySafetyPanel,
  openHtmlPrintPreview,
} from "./MedicalProSuitePanels";
import { buildWhatsAppUrl } from "@/lib/app-prefs";
import { localISODate, round2 } from "@/lib/format";
import { buildWarehouseBalanceMap } from "@/lib/inventory";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import { buildWasteEntryInput } from "@/lib/retail-food-ops";
import {
  loadClinicEmrState,
  saveClinicEmrState,
  type ClinicEmrState,
  type MedicalDepartmentType,
} from "@/lib/clinic-emr";
import {
  buildLabSampleFromClinicalOrder,
  extractPendingClinicalOrders,
  markClinicalOrderCompleted,
} from "@/lib/batch2-pos-bridges";
import {
  STORAGE_MODE_LABELS,
  buildDoctorRevenueEntryInput,
  buildDosageLabelPrintHtml,
  buildInsuranceSaleEntryInput,
  classifyExpiryStatus,
  classifyWarrantyStatus,
  computeBonusSummary,
  computeDoctorSplit,
  computeInsuranceSplit,
  computeLabPackageSummary,
  computeOpticalOrderBalance,
  computeReferralCommission,
  computeTreatmentPlanProgress,
  findDrugAlternatives,
  formatDosageLabel,
  formatRxEyeSummary,
  loadHealthState,
  mergeInventoryItemsIntoBatches,
  saveHealthState,
  sortBatchesFefo,
  summarizeDrugBatches,
  type DosageForm,
  type DrugBatchRecord,
  type HealthcareOpsState,
  type OpticalOrderStatus,
  type QueueStatus,
  type SampleStatus,
  type StorageMode,
} from "@/lib/healthcare-ops";

type TabId =
  | "pharma_batches"
  | "pharma_billing"
  | "clinic_queue"
  | "clinic_emr"
  | "clinic_doctors"
  | "lab_catalog"
  | "lab_samples"
  | "optical"
  | "supplies"
  | "patient_file";

interface TabDef {
  id: TabId;
  label: string;
  icon: typeof Pill;
}

const ALL_TABS: Record<TabId, TabDef> = {
  pharma_batches: { id: "pharma_batches", label: "الأدوية والدفعات والبدائل", icon: Pill },
  pharma_billing: { id: "pharma_billing", label: "التأمين والجرعة والبونص", icon: ShieldCheck },
  clinic_queue: { id: "clinic_queue", label: "الاستقبال والطابور", icon: Users },
  clinic_emr: { id: "clinic_emr", label: "شاشة الطبيب (EMR)", icon: Stethoscope },
  clinic_doctors: { id: "clinic_doctors", label: "نسب الأطباء والتصفية", icon: UserCheck },
  lab_catalog: { id: "lab_catalog", label: "الفحوصات والباقات والمحاليل", icon: FlaskConical },
  lab_samples: { id: "lab_samples", label: "العينات والإحالات", icon: ClipboardList },
  optical: { id: "optical", label: "مقاسات النظر والتفصيل", icon: Glasses },
  supplies: { id: "supplies", label: "التبريد والأجهزة والضمان", icon: Snowflake },
  patient_file: { id: "patient_file", label: "ملف المريض والطباعة الرسمية", icon: FileSpreadsheet },
};

const makeId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function HealthOpsManager() {
  const { activeCompanyId, businessProfile, company, entries, parties, items, warehouses, submitEntry, money, toast } = useApp();
  const today = useMemo(() => localISODate(), []);

  const [state, setState] = useState<HealthcareOpsState>(() => loadHealthState(activeCompanyId));
  const [emr, setEmr] = useState<ClinicEmrState>(() => loadClinicEmrState(activeCompanyId));
  const [emrPrefill, setEmrPrefill] = useState<{
    patientId?: string;
    patientName: string;
    patientPhone?: string;
    doctorName?: string;
    department?: MedicalDepartmentType;
  } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setState(loadHealthState(activeCompanyId));
      setEmr(loadClinicEmrState(activeCompanyId));
    }, 0);
    return () => window.clearTimeout(t);
  }, [activeCompanyId]);

  const persist = (next: HealthcareOpsState): boolean => {
    const ok = saveHealthState(activeCompanyId, next);
    if (ok) setState(next);
    else toast("error", "تعذر حفظ بيانات القطاع الصحي محلياً (قد تكون مساحة التخزين ممتلئة).");
    return ok;
  };

  const persistEmr = (next: ClinicEmrState): boolean => {
    const ok = saveClinicEmrState(activeCompanyId, next);
    if (ok) setEmr(next);
    else toast("error", "تعذر حفظ السجل السريري محلياً (قد تكون مساحة التخزين ممتلئة).");
    return ok;
  };

  const visibleTabs = useMemo<TabDef[]>(() => {
    const f = businessProfile.features;
    const ids: TabId[] = [];
    if (f.insuranceBilling || businessProfile.id === "pharmacy") {
      ids.push("pharma_batches", "pharma_billing");
    }
    if (f.doctorCommissions || businessProfile.id === "clinic") {
      ids.push("clinic_queue", "clinic_emr", "clinic_doctors");
    }
    if (f.labPackages || businessProfile.id === "medical_lab") {
      ids.push("lab_catalog", "lab_samples");
    }
    if (f.opticalRx || businessProfile.id === "optics") {
      ids.push("optical");
    }
    if (f.coldChainDevices || businessProfile.id === "medical_vet_supplies") {
      ids.push("supplies");
    }
    if (ids.length === 0) {
      ids.push("pharma_batches", "clinic_queue", "lab_catalog", "optical", "supplies");
    }
    if (!ids.includes("patient_file")) ids.push("patient_file");
    return ids.map((id) => ALL_TABS[id]);
  }, [businessProfile]);

  const [activeTab, setActiveTab] = useState<TabId>(() => visibleTabs[0]?.id ?? "pharma_batches");
  const currentTab: TabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? "pharma_batches");

  // ---------- PHARMACY: BATCHES & SMART ALTERNATIVES ----------
  const [dTrade, setDTrade] = useState("");
  const [dSci, setDSci] = useState("");
  const [dStrength, setDStrength] = useState("500mg");
  const [dForm, setDForm] = useState<DosageForm>("أقراص");
  const [dMaker, setDMaker] = useState("");
  const [dBatch, setDBatch] = useState("");
  const [dExpiry, setDExpiry] = useState("2027-06-30");
  const [dQty, setDQty] = useState("20");
  const [dUnit, setDUnit] = useState("علبة");
  const [dPrice, setDPrice] = useState("1500");
  const [dShelf, setDShelf] = useState("رف A1");
  const [dColdChain, setDColdChain] = useState(false);
  const [batchFilter, setBatchFilter] = useState<"all" | "expired" | "soon" | "cold" | "inventory">("all");
  const [batchSearch, setBatchSearch] = useState("");
  const [altQuery, setAltQuery] = useState("");
  const [altStrength, setAltStrength] = useState("");

  const defaultWarehouseId = useMemo(
    () => warehouses.find((w) => w.active !== false)?.id ?? warehouses[0]?.id ?? "",
    [warehouses],
  );
  const unitOptions = useMemo(
    () =>
      businessProfile.defaultUnits?.length
        ? businessProfile.defaultUnits
        : ["علبة", "شريط", "قرص", "كبسولة", "عبوة", "زجاجة", "كرتون", "أمبولة"],
    [businessProfile.defaultUnits],
  );
  const allItemMeta = useMemo(() => loadAllItemMeta(activeCompanyId), [activeCompanyId]);
  const warehouseBalances = useMemo(() => {
    if (!defaultWarehouseId) return null;
    return buildWarehouseBalanceMap(entries, items, warehouses, defaultWarehouseId);
  }, [entries, items, warehouses, defaultWarehouseId]);

  const fefoBatches = useMemo(
    () => mergeInventoryItemsIntoBatches(items, allItemMeta, warehouseBalances, state.drugBatches),
    [items, allItemMeta, warehouseBalances, state.drugBatches],
  );
  const batchSummary = useMemo(() => summarizeDrugBatches(fefoBatches, today, 90), [fefoBatches, today]);
  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return fefoBatches.filter((b) => {
      if (batchFilter === "expired" && classifyExpiryStatus(b.expiryDate, today).status !== "expired") return false;
      if (batchFilter === "soon" && classifyExpiryStatus(b.expiryDate, today, 90).status !== "expiring_soon") return false;
      if (batchFilter === "cold" && !b.coldChain) return false;
      if (batchFilter === "inventory" && b.source !== "inventory") return false;
      if (q) {
        const hay = `${b.tradeName} ${b.scientificName} ${b.batchNo} ${b.manufacturer} ${b.shelfLocation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [fefoBatches, batchFilter, batchSearch, today]);
  const alternatives = useMemo(
    () => findDrugAlternatives(fefoBatches, { scientificName: altQuery, strength: altStrength }, today),
    [fefoBatches, altQuery, altStrength, today],
  );

  const addDrugBatch = () => {
    if (!dTrade.trim() || !dSci.trim() || !dBatch.trim()) {
      toast("warn", "أدخل الاسم التجاري والمادة الفعالة ورقم التشغيلة.");
      return;
    }
    persist({
      ...state,
      drugBatches: [
        {
          id: makeId("DRG"),
          tradeName: dTrade.trim(),
          scientificName: dSci.trim(),
          strength: dStrength.trim(),
          dosageForm: dForm,
          manufacturer: dMaker.trim(),
          batchNo: dBatch.trim(),
          expiryDate: dExpiry,
          quantity: Math.max(0, Number(dQty) || 0),
          unit: dUnit.trim() || "علبة",
          unitPrice: Math.max(0, Number(dPrice) || 0),
          shelfLocation: dShelf.trim(),
          coldChain: dColdChain,
          source: "manual",
        },
        ...state.drugBatches,
      ],
    });
    setDTrade("");
    setDBatch("");
    setDColdChain(false);
    toast("success", "تم إضافة الدفعة الدوائية وفق ترتيب FEFO");
  };

  const writeOffExpiredBatch = (batch: DrugBatchRecord) => {
    if (batch.quantity <= 0) {
      toast("warn", "لا توجد كمية متاحة للتسوية.");
      return;
    }
    const unitCost = batch.unitPrice > 0 ? batch.unitPrice : 0;
    const entryInp = buildWasteEntryInput({
      date: today,
      itemName: `${batch.tradeName} (تشغيلة ${batch.batchNo})`,
      quantity: batch.quantity,
      unit: batch.unit,
      unitCost,
      reason: "دواء منتهي الصلاحية",
      baseCurrency: company.baseCurrency,
      ...(batch.source === "inventory" && batch.itemCode && defaultWarehouseId
        ? { itemCode: batch.itemCode, warehouseId: defaultWarehouseId }
        : {}),
    });
    if (!entryInp) {
      toast("warn", "حدد سعر تكلفة للدفعة قبل ترحيل قيد الإتلاف.");
      return;
    }
    const res = submitEntry(entryInp, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل قيد التالف", res.errors.join(" — "));
      return;
    }
    if (batch.source !== "inventory") {
      persist({
        ...state,
        drugBatches: state.drugBatches.filter((x) => x.id !== batch.id),
      });
    }
    toast("success", "تم ترحيل قيد إتلاف دواء منتهي الصلاحية", `القيد ${res.entry?.no ?? ""}`);
  };

  // ---------- PHARMACY: INSURANCE, DOSAGE & BONUS ----------
  const customerParties = useMemo(
    () => parties.filter((p) => p.active !== false && p.kind === "customer"),
    [parties],
  );
  const [insDrug, setInsDrug] = useState("");
  const [insPatient, setInsPatient] = useState("");
  const [insPartyId, setInsPartyId] = useState("");
  const [insComp, setInsComp] = useState("شركة التأمين الوطنية");
  const [insTotal, setInsTotal] = useState("10000");
  const [insCopayPct, setInsCopayPct] = useState("20");
  const selectedInsParty = useMemo(
    () => customerParties.find((p) => p.id === insPartyId) ?? null,
    [customerParties, insPartyId],
  );
  const insSplit = useMemo(() => computeInsuranceSplit(Number(insTotal) || 0, Number(insCopayPct) || 0), [insTotal, insCopayPct]);

  const postInsuranceSale = () => {
    const companyLabel = selectedInsParty?.name || insComp.trim() || "شركة تأمين";
    const entryInp = buildInsuranceSaleEntryInput({
      date: today,
      drugName: insDrug.trim() || "أدوية بوصفة",
      patientName: insPatient.trim() || "مريض",
      insuranceCompany: companyLabel,
      insurancePartyId: selectedInsParty?.id || undefined,
      totalAmount: Number(insTotal) || 0,
      patientCopayPct: Number(insCopayPct) || 0,
      baseCurrency: company.baseCurrency,
    });
    if (!entryInp) {
      toast("warn", "أدخل إجمالي الفاتورة أولاً.");
      return;
    }
    const res = submitEntry(entryInp, "post");
    if (!res.ok) {
      toast("error", "تعذر ترحيل فاتورة التأمين", res.errors.join(" — "));
      return;
    }
    toast(
      "success",
      "تم ترحيل صرف التأمين الطبي",
      `القيد ${res.entry?.no ?? ""} — ${selectedInsParty ? `ذمم ${companyLabel} (1121)` : "تحصيل معلق (1101)"} • تحمل المريض ${money(insSplit.patientShare)}`,
    );
  };

  const [lblDrug, setLblDrug] = useState("أموكسيسيلين 500mg");
  const [lblDose, setLblDose] = useState("كبسولة واحدة");
  const [lblEvery, setLblEvery] = useState("8");
  const [lblMeal, setLblMeal] = useState<"بعد الأكل" | "قبل الأكل" | "مع الأكل" | "عند اللزوم">("بعد الأكل");
  const [lblDays, setLblDays] = useState("7");
  const dosageText = useMemo(
    () => formatDosageLabel({ drugName: lblDrug, dose: lblDose, everyHours: lblEvery, mealTiming: lblMeal, durationDays: lblDays }),
    [lblDrug, lblDose, lblEvery, lblMeal, lblDays],
  );

  const copyDosageLabel = async () => {
    try {
      await navigator.clipboard.writeText(dosageText);
      toast("success", "تم نسخ نص الجرعة الدوائية");
    } catch {
      toast("info", "انسخ النص يدوياً من المعاينة.");
    }
  };

  const printDosageLabel = () => {
    openHtmlPrintPreview(
      buildDosageLabelPrintHtml({
        companyName: company.name,
        textAr: dosageText,
        patientName: insPatient.trim(),
        date: today,
      }),
    );
  };

  const [bonPaid, setBonPaid] = useState("10");
  const [bonFree, setBonFree] = useState("2");
  const [bonPrice, setBonPrice] = useState("1200");
  const bonSummary = useMemo(
    () => computeBonusSummary(Number(bonPaid) || 0, Number(bonFree) || 0, Number(bonPrice) || 0),
    [bonPaid, bonFree, bonPrice],
  );

  // ---------- CLINIC: PATIENTS & QUEUE ----------
  const [pName, setPName] = useState("");
  const [pAge, setPAge] = useState("30");
  const [pPhone, setPPhone] = useState("");
  const [pAllergy, setPAllergy] = useState("");
  const [pHistory, setPHistory] = useState("");

  const addPatient = () => {
    if (!pName.trim()) { toast("warn", "أدخل اسم المريض."); return; }
    persist({
      ...state,
      patients: [
        { id: makeId("PAT"), name: pName.trim(), age: Number(pAge) || 0, phone: pPhone.trim(), allergies: pAllergy.trim(), history: pHistory.trim(), lastVisit: today },
        ...state.patients,
      ],
    });
    setPName(""); setPPhone(""); setPAllergy(""); setPHistory("");
    toast("success", "تم فتح ملف المريض الإلكتروني");
  };

  const [qPatient, setQPatient] = useState("");
  const [qDoctor, setQDoctor] = useState("د. أحمد المنصور");
  const [qService, setQService] = useState("كشفية أولى");
  const [qFee, setQFee] = useState("5000");
  const [qTime, setQTime] = useState("10:30");

  const addAppointment = () => {
    if (!qPatient.trim()) { toast("warn", "أدخل اسم المريض."); return; }
    persist({
      ...state,
      appointments: [
        { id: makeId("APT"), patientName: qPatient.trim(), doctorName: qDoctor.trim(), serviceName: qService.trim(), fee: Number(qFee) || 0, timeSlot: qTime, status: "waiting" },
        ...state.appointments,
      ],
    });
    setQPatient("");
    toast("success", "تمت إضافة المريض إلى دور الانتظار");
  };

  const cycleQueue = (id: string) => {
    const nextMap: Record<QueueStatus, QueueStatus> = {
      waiting: "with_doctor",
      with_doctor: "completed",
      completed: "cancelled",
      cancelled: "waiting",
    };
    persist({ ...state, appointments: state.appointments.map((a) => a.id === id ? { ...a, status: nextMap[a.status] } : a) });
  };

  // ---------- CLINIC: DOCTOR SPLIT & INSTALLMENT PLANS ----------
  const [docName, setDocName] = useState("د. أحمد المنصور");
  const [docService, setDocService] = useState("كشفية / إجراء طبي");
  const [docFee, setDocFee] = useState("10000");
  const [docPct, setDocPct] = useState("40");
  const [docPayMode, setDocPayMode] = useState<"cash" | "credit">("cash");
  const docSplit = useMemo(() => computeDoctorSplit(Number(docFee) || 0, Number(docPct) || 0), [docFee, docPct]);

  const postDoctorRevenue = () => {
    const entryInp = buildDoctorRevenueEntryInput({
      date: today,
      doctorName: docName.trim() || "الطبيب",
      serviceName: docService.trim() || "كشفية",
      fee: Number(docFee) || 0,
      doctorPct: Number(docPct) || 0,
      paymentMode: docPayMode,
      baseCurrency: company.baseCurrency,
    });
    if (!entryInp) { toast("warn", "أدخل قيمة الكشفية أولاً."); return; }
    const res = submitEntry(entryInp, "post");
    if (!res.ok) { toast("error", "تعذر الترحيل", res.errors.join(" — ")); return; }
    persist({
      ...state,
      doctorSettlements: [
        {
          id: makeId("DOC"),
          date: today,
          doctorName: docName.trim(),
          serviceName: docService.trim(),
          fee: docSplit.fee,
          doctorPct: Number(docPct) || 0,
          doctorShare: docSplit.doctorShare,
          clinicShare: docSplit.clinicShare,
          entryNo: res.entry?.no,
        },
        ...state.doctorSettlements,
      ],
    });
    toast("success", "تم ترحيل حصة الطبيب والمركز", `القيد ${res.entry?.no ?? ""}`);
  };

  const [tpPatient, setTpPatient] = useState("");
  const [tpTitle, setTpTitle] = useState("تقويم أسنان شامل");
  const [tpTotal, setTpTotal] = useState("250000");
  const [tpPaid, setTpPaid] = useState("50000");
  const [tpSessions, setTpSessions] = useState("10");

  const addTreatmentPlan = () => {
    if (!tpPatient.trim() || !tpTitle.trim()) { toast("warn", "أدخل اسم المريض وخطة العلاج."); return; }
    persist({
      ...state,
      treatmentPlans: [
        { id: makeId("TP"), patientName: tpPatient.trim(), planTitle: tpTitle.trim(), totalCost: Number(tpTotal) || 0, paidAmount: Number(tpPaid) || 0, sessionsTotal: Number(tpSessions) || 1, sessionsDone: 1 },
        ...state.treatmentPlans,
      ],
    });
    setTpPatient("");
    toast("success", "تم إنشاء خطة العلاج المقسطة");
  };

  const payPlanInstallment = (id: string, amount: number) => {
    if (amount <= 0) return;
    persist({
      ...state,
      treatmentPlans: state.treatmentPlans.map((tp) => tp.id === id
        ? { ...tp, paidAmount: Math.min(tp.totalCost, round2(tp.paidAmount + amount)), sessionsDone: Math.min(tp.sessionsTotal, tp.sessionsDone + 1) }
        : tp),
    });
    toast("success", `تم تسجيل دفعة ${money(amount)}`);
  };

  // ---------- LAB: CATALOG, PACKAGES, REAGENTS ----------
  const [ltName, setLtName] = useState("");
  const [ltPrice, setLtPrice] = useState("3000");
  const [ltMale, setLtMale] = useState("13.5–17.5 g/dL");
  const [ltFemale, setLtFemale] = useState("12.0–15.5 g/dL");
  const [ltChild, setLtChild] = useState("11.0–14.0 g/dL");
  const [ltReagent, setLtReagent] = useState("");

  const addLabTest = () => {
    if (!ltName.trim()) { toast("warn", "أدخل اسم التحليل."); return; }
    persist({
      ...state,
      labTests: [
        { id: makeId("TST"), name: ltName.trim(), price: Number(ltPrice) || 0, maleRange: ltMale, femaleRange: ltFemale, childRange: ltChild, reagentUsed: ltReagent },
        ...state.labTests,
      ],
    });
    setLtName("");
    toast("success", "تمت إضافة التحليل بالقيم المرجعية");
  };

  const [lpName, setLpName] = useState("باقة الفحص الشامل");
  const [lpTests, setLpTests] = useState("CBC + وظائف كبد + وظائف كلى + سكر تراكمي");
  const [lpIndTotal, setLpIndTotal] = useState("22000");
  const [lpPkgPrice, setLpPkgPrice] = useState("16500");
  const lpSummary = useMemo(() => computeLabPackageSummary(Number(lpIndTotal) || 0, Number(lpPkgPrice) || 0), [lpIndTotal, lpPkgPrice]);

  const addLabPackage = () => {
    if (!lpName.trim()) return;
    persist({
      ...state,
      labPackages: [
        { id: makeId("PKG"), name: lpName.trim(), includedTests: lpTests.trim(), individualTotal: Number(lpIndTotal) || 0, packagePrice: Number(lpPkgPrice) || 0 },
        ...state.labPackages,
      ],
    });
    toast("success", "تم حفظ باقة التحاليل");
  };

  const [rgName, setRgName] = useState("");
  const [rgQty, setRgQty] = useState("10");
  const [rgMin, setRgMin] = useState("5");
  const [rgExp, setRgExp] = useState("2027-04-01");

  const addReagent = () => {
    if (!rgName.trim()) return;
    persist({
      ...state,
      reagents: [
        { id: makeId("RG"), name: rgName.trim(), quantity: Number(rgQty) || 0, minQty: Number(rgMin) || 0, unit: "كيت", expiryDate: rgExp },
        ...state.reagents,
      ],
    });
    setRgName("");
    toast("success", "تم إضافة المحلول المخبري");
  };

  // ---------- LAB: SAMPLES & REFERRALS ----------
  const [smPatient, setSmPatient] = useState("");
  const [smPhone, setSmPhone] = useState("");
  const [smTest, setSmTest] = useState("باقة الفحص الشامل");
  const [smDoc, setSmDoc] = useState("");
  const [smFee, setSmFee] = useState("16500");
  const [refPct, setRefPct] = useState("15");
  const refCalc = useMemo(() => computeReferralCommission(Number(smFee) || 0, Number(refPct) || 0), [smFee, refPct]);

  const addLabSample = () => {
    if (!smPatient.trim()) { toast("warn", "أدخل اسم المراجع."); return; }
    persist({
      ...state,
      labSamples: [
        { id: makeId("SMP"), date: today, patientName: smPatient.trim(), phone: smPhone.trim(), testOrPackage: smTest.trim(), referringDoctor: smDoc.trim(), fee: Number(smFee) || 0, status: "collected" },
        ...state.labSamples,
      ],
    });
    setSmPatient(""); setSmPhone("");
    toast("success", "تم تسجيل العينة المخبرية");
  };

  const cycleSample = (id: string) => {
    const next: Record<SampleStatus, SampleStatus> = { collected: "testing", testing: "ready", ready: "collected" };
    const target = state.labSamples.find((s) => s.id === id);
    const nextStatus = target ? next[target.status] : "testing";
    let nextReagents = state.reagents;
    let deductedName = "";
    // عند انتقال العينة إلى جاهزة: خصم وحدة محلول/كاشف مرتبط تلقائياً
    if (target && nextStatus === "ready" && state.reagents.length > 0) {
      const matchedCatalog = state.labTests.find((t) =>
        t.name.trim().toLowerCase() === target.testOrPackage.trim().toLowerCase()
        || target.testOrPackage.toLowerCase().includes(t.name.trim().toLowerCase()),
      );
      const rKey = (matchedCatalog?.reagentUsed || target.testOrPackage).trim().toLowerCase();
      const rIdx = state.reagents.findIndex((r) => {
        const rn = r.name.trim().toLowerCase();
        return r.quantity > 0 && (rn === rKey || rn.includes(rKey) || rKey.includes(rn));
      });
      if (rIdx >= 0) {
        nextReagents = state.reagents.map((r, i) =>
          i === rIdx ? { ...r, quantity: Math.max(0, r.quantity - 1) } : r,
        );
        deductedName = state.reagents[rIdx].name;
      }
    }
    persist({
      ...state,
      reagents: nextReagents,
      labSamples: state.labSamples.map((s) => (s.id === id ? { ...s, status: nextStatus } : s)),
    });
    if (deductedName) {
      toast("info", `تم خصم وحدة من المحلول/الكاشف (${deductedName}) تلقائياً.`);
    }
  };

  const pendingEmrLabOrders = useMemo(
    () => extractPendingClinicalOrders(emr, "lab"),
    [emr],
  );

  const acceptClinicLabOrder = (orderId: string) => {
    const found = pendingEmrLabOrders.find((p) => p.order.id === orderId);
    if (!found) return;
    const newSample = buildLabSampleFromClinicalOrder(found.order, found.visit, today);
    persist({ ...state, labSamples: [newSample, ...state.labSamples] });
    persistEmr(markClinicalOrderCompleted(emr, orderId));
    toast("success", `تم تحويل طلب المختبر (${newSample.testOrPackage}) إلى طابور العينات.`);
  };

  // ---------- OPTICAL: RX & WORKSHOP ORDERS ----------
  const [rxName, setRxName] = useState("");
  const [rxPhone, setRxPhone] = useState("");
  const [rxPd, setRxPd] = useState("63");
  const [odSph, setOdSph] = useState("-1.25");
  const [odCyl, setOdCyl] = useState("-0.50");
  const [odAxis, setOdAxis] = useState("90");
  const [odAdd, setOdAdd] = useState("");
  const [osSph, setOsSph] = useState("-1.50");
  const [osCyl, setOsCyl] = useState("-0.25");
  const [osAxis, setOsAxis] = useState("85");
  const [osAdd, setOsAdd] = useState("");
  const [rxNotes, setRxNotes] = useState("");

  const addOpticalRx = () => {
    if (!rxName.trim()) { toast("warn", "أدخل اسم العميل."); return; }
    persist({
      ...state,
      opticalRx: [
        {
          id: makeId("RX"),
          customerName: rxName.trim(),
          phone: rxPhone.trim(),
          date: today,
          pd: rxPd,
          od: { sph: odSph, cyl: odCyl, axis: odAxis, add: odAdd },
          os: { sph: osSph, cyl: osCyl, axis: osAxis, add: osAdd },
          notes: rxNotes.trim(),
        },
        ...state.opticalRx,
      ],
    });
    setRxName(""); setRxPhone(""); setRxNotes("");
    toast("success", "تم حفظ وصفة مقاسات النظر (OD/OS)");
  };

  const [opCust, setOpCust] = useState("");
  const [opFrame, setOpFrame] = useState("إطار معدني ذهبي");
  const [opLens, setOpLens] = useState("عدسات طبية مضغوطة 1.61");
  const [opCoat, setOpCoat] = useState("Blue Cut + مضادة للانعكاس");
  const [opTotal, setOpTotal] = useState("35000");
  const [opDeposit, setOpDeposit] = useState("15000");
  const [opDelivery, setOpDelivery] = useState(today);

  const addOpticalOrder = () => {
    if (!opCust.trim()) { toast("warn", "أدخل اسم العميل."); return; }
    persist({
      ...state,
      opticalOrders: [
        {
          id: makeId("OPT"),
          customerName: opCust.trim(),
          frameDesc: opFrame.trim(),
          lensDesc: opLens.trim(),
          coating: opCoat.trim(),
          totalAmount: Number(opTotal) || 0,
          deposit: Number(opDeposit) || 0,
          expectedDelivery: opDelivery,
          status: "in_workshop",
        },
        ...state.opticalOrders,
      ],
    });
    setOpCust("");
    toast("success", "تم تسجيل أمر تفصيل النظارة");
  };

  const cycleOpticalStatus = (id: string) => {
    const next: Record<OpticalOrderStatus, OpticalOrderStatus> = {
      in_workshop: "ready",
      ready: "delivered",
      delivered: "in_workshop",
    };
    persist({ ...state, opticalOrders: state.opticalOrders.map((o) => o.id === id ? { ...o, status: next[o.status] } : o) });
  };

  // ---------- MEDICAL & VET SUPPLIES ----------
  const [sbName, setSbName] = useState("");
  const [sbBatch, setSbBatch] = useState("");
  const [sbExp, setSbExp] = useState("2027-05-01");
  const [sbQty, setSbQty] = useState("50");
  const [sbUnit, setSbUnit] = useState("علبة");
  const [sbStorage, setSbStorage] = useState<StorageMode>("chilled_2_8");

  const addSupplyBatch = () => {
    if (!sbName.trim() || !sbBatch.trim()) { toast("warn", "أدخل اسم المستلزم ورقم التشغيلة."); return; }
    persist({
      ...state,
      supplyBatches: [
        { id: makeId("SUP"), name: sbName.trim(), batchNo: sbBatch.trim(), expiryDate: sbExp, quantity: Number(sbQty) || 0, unit: sbUnit.trim(), storageMode: sbStorage },
        ...state.supplyBatches,
      ],
    });
    setSbName(""); setSbBatch("");
    toast("success", "تم حفظ دفعة المستلزمات");
  };

  const [dvName, setDvName] = useState("");
  const [dvBrand, setDvBrand] = useState("");
  const [dvSerial, setDvSerial] = useState("");
  const [dvClient, setDvClient] = useState("");
  const [dvWarranty, setDvWarranty] = useState("2027-12-31");
  const [dvCalib, setDvCalib] = useState("2027-06-30");

  const addDevice = () => {
    if (!dvName.trim() || !dvSerial.trim()) { toast("warn", "أدخل اسم الجهاز والرقم التسلسلي."); return; }
    persist({
      ...state,
      devices: [
        { id: makeId("DEV"), deviceName: dvName.trim(), brand: dvBrand.trim(), serialNo: dvSerial.trim(), clientName: dvClient.trim(), warrantyEnd: dvWarranty, nextCalibration: dvCalib, status: "active" },
        ...state.devices,
      ],
    });
    setDvName(""); setDvSerial(""); setDvClient("");
    toast("success", "تم تسجيل الجهاز الطبي بالرقم التسلسلي والضمان");
  };

  const toggleDeviceStatus = (id: string) => {
    persist({
      ...state,
      devices: state.devices.map((d) => d.id === id ? { ...d, status: d.status === "active" ? "maintenance" : "active" } : d),
    });
  };

  const queueMeta: Record<QueueStatus, { label: string; tone: "amber" | "blue" | "green" | "gray" }> = {
    waiting: { label: "في الانتظار", tone: "amber" },
    with_doctor: { label: "عند الطبيب", tone: "blue" },
    completed: { label: "تم الكشف", tone: "green" },
    cancelled: { label: "ملغي", tone: "gray" },
  };

  const sampleMeta: Record<SampleStatus, { label: string; tone: "amber" | "blue" | "green" }> = {
    collected: { label: "تم السحب", tone: "amber" },
    testing: { label: "قيد الفحص", tone: "blue" },
    ready: { label: "جاهز للتسليم", tone: "green" },
  };

  const optMeta: Record<OpticalOrderStatus, { label: string; tone: "amber" | "blue" | "green" }> = {
    in_workshop: { label: "قيد التجهيز", tone: "amber" },
    ready: { label: "جاهز للاستلام", tone: "blue" },
    delivered: { label: "تم التسليم", tone: "green" },
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md">
            <Stethoscope size={20} />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-navy-900 sm:text-xl">
              {businessProfile.name} — العمليات الطبية المتخصصة
            </h1>
            <p className="text-xs text-muted">
              أدوات القطاع الصحي والطبي متكاملة مع دليل الحسابات ونظام القيود الموحد.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businessProfile.features.pos && (
            <Link href="/pos" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
              <HeartPulse size={14} className="text-ok" /> شاشة الصرف / الاستقبال
            </Link>
          )}
          {businessProfile.id === "pharmacy" && (
            <>
              <Link href="/items" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
                <Package size={14} className="text-accent" /> الأدوية والباركود
              </Link>
              <Link href="/purchases" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
                <ShoppingCart size={14} className="text-indigo" /> توريد الأدوية
              </Link>
              <Link href="/parties" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
                <Users size={14} className="text-warn" /> العملاء وشركات التأمين
              </Link>
            </>
          )}
          {businessProfile.features.quotes && (
            <Link href="/quotes" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-navy-900 hover:bg-surface-2">
              <FileSpreadsheet size={14} className="text-accent" /> عروض الأسعار الرسمية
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
      {/* TAB: PHARMACY BATCHES (FEFO) + SMART ALTERNATIVES                 */}
      {/* ================================================================= */}
      {currentTab === "pharma_batches" && (
        <div className="space-y-4">
          {/* Batch KPI Summary Row */}
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <SummaryTile
              label="منتهي الصلاحية"
              value={`${batchSummary.expiredCount} (${money(batchSummary.expiredValue)})`}
              tone={batchSummary.expiredCount > 0 ? "bad" : "ok"}
            />
            <SummaryTile
              label="قريب الانتهاء (≤ 90ي)"
              value={`${batchSummary.soonCount} (${money(batchSummary.soonValue)})`}
              tone={batchSummary.soonCount > 0 ? "amber" : "ok"}
            />
            <SummaryTile
              label="أصناف ثلاجة (2°–8°م)"
              value={`${batchSummary.coldChainCount} دفعة`}
              tone="indigo"
            />
            <SummaryTile
              label="إجمالي الدفعات / القيمة"
              value={`${batchSummary.totalBatches} (${money(batchSummary.totalValue)})`}
              tone="blue"
            />
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.08fr_0.92fr]">
            <div className="surface-card space-y-4 p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Pill size={16} className="text-ok" /> بطاقة الدواء والدفعات (ترتيب FEFO التلقائي)
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <Field label="الاسم التجاري"><input value={dTrade} onChange={(e) => setDTrade(e.target.value)} placeholder="أموكسيل 500" className={inputCls} /></Field>
                <Field label="المادة الفعالة (العلمي)"><input value={dSci} onChange={(e) => setDSci(e.target.value)} placeholder="Amoxicillin" className={inputCls} /></Field>
                <Field label="التركيز"><input value={dStrength} onChange={(e) => setDStrength(e.target.value)} placeholder="500mg" className={inputCls} /></Field>
                <Field label="الشكل الصيدلاني">
                  <select value={dForm} onChange={(e) => setDForm(e.target.value as DosageForm)} className={inputCls}>
                    {["أقراص", "كبسولات", "شراب", "أمبول", "مرهم", "قطرة", "بخاخ", "لبوس", "محلول وريدي"].map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </Field>
                <Field label="الشركة المصنعة"><input value={dMaker} onChange={(e) => setDMaker(e.target.value)} className={inputCls} /></Field>
                <Field label="موقع الرف / الثلاجة"><input value={dShelf} onChange={(e) => setDShelf(e.target.value)} className={inputCls} /></Field>
                <Field label="رقم التشغيلة (Batch)"><input value={dBatch} onChange={(e) => setDBatch(e.target.value)} placeholder="LOT-26-01" className={`${inputCls} num`} /></Field>
                <Field label="تاريخ الانتهاء"><input type="date" value={dExpiry} onChange={(e) => setDExpiry(e.target.value)} className={inputCls} /></Field>
                <Field label="الكمية / الوحدة">
                  <div className="flex gap-1.5">
                    <input type="number" min="0" value={dQty} onChange={(e) => setDQty(e.target.value)} className={`${inputCls} num w-20`} />
                    <select value={dUnit} onChange={(e) => setDUnit(e.target.value)} className={inputCls}>
                      {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                </Field>
                <Field label="سعر الوحدة">
                  <input type="number" min="0" value={dPrice} onChange={(e) => setDPrice(e.target.value)} className={`${inputCls} num`} />
                </Field>
                <div className="flex items-end sm:col-span-2">
                  <label className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface-2/60 px-3 text-xs font-bold text-navy-900">
                    <input
                      type="checkbox"
                      checked={dColdChain}
                      onChange={(e) => setDColdChain(e.target.checked)}
                      className="h-4 w-4 accent-accent"
                    />
                    <Snowflake size={14} className="text-accent" />
                    <span>دواء ثلاجة / سلسلة تبريد (2°–8°م)</span>
                  </label>
                </div>
              </div>
              <Btn variant="primary" onClick={addDrugBatch} className="btn-3d-primary w-full justify-center">
                <Plus size={15} /> إضافة دفعة دواء جديدة
              </Btn>

              <div className="space-y-2.5 border-t border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-navy-900">
                  <span>ترتيب الصرف FEFO (الأقرب انتهاءً أولاً)</span>
                  <span className="num text-muted">{filteredBatches.length} / {fefoBatches.length} دفعة</span>
                </div>

                {/* Filter chips & search */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    ["all", "الكل"],
                    ["expired", `منتهي (${batchSummary.expiredCount})`],
                    ["soon", `قريب ≤ 90ي (${batchSummary.soonCount})`],
                    ["cold", `ثلاجة (${batchSummary.coldChainCount})`],
                    ["inventory", "من المخزون"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setBatchFilter(key)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                        batchFilter === key
                          ? "border-accent bg-accent text-accent-ink"
                          : "border-line bg-surface-2/60 text-sub hover:text-navy-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    value={batchSearch}
                    onChange={(e) => setBatchSearch(e.target.value)}
                    placeholder="ابحث بالاسم التجاري أو العلمي أو رقم التشغيلة..."
                    className={`${inputCls} ps-8 text-xs`}
                  />
                </div>

                {filteredBatches.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
                    {fefoBatches.length === 0
                      ? "أضف أول دواء أو سجّل أصنافاً بتاريخ انتهاء في شاشة الأدوية والباركود لتفعيل ترتيب FEFO تلقائياً."
                      : "لا توجد دفعات تطابق الفلتر أو البحث الحالي."}
                  </div>
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto scroll-thin pe-1">
                    {filteredBatches.slice(0, 60).map((b) => {
                      const exp = classifyExpiryStatus(b.expiryDate, today);
                      return (
                        <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 font-bold text-navy-900">
                              <span>{b.tradeName}</span>
                              {b.strength && <span className="text-[11px] text-muted">({b.dosageForm} • {b.strength})</span>}
                              {b.coldChain && (
                                <Badge tone="blue"><Snowflake size={10} className="inline me-0.5" />ثلاجة</Badge>
                              )}
                              {b.source === "inventory" && (
                                <Link href="/items" className="inline-flex">
                                  <Badge tone="gray">من المخزون</Badge>
                                </Link>
                              )}
                            </div>
                            <div className="text-[11px] text-sub">
                              العلمي: <span className="font-semibold">{b.scientificName}</span> • تشغيلة: <span className="num">{b.batchNo}</span> • {b.shelfLocation}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="num text-[11px] font-bold">{b.quantity} {b.unit}</span>
                            <Badge tone={exp.status === "expired" ? "red" : exp.status === "expiring_soon" ? "amber" : "green"}>
                              {exp.status === "expired" ? "منتهي الصلاحية" : exp.status === "expiring_soon" ? `قريب (${exp.daysRemaining}ي)` : b.expiryDate}
                            </Badge>
                            {exp.status === "expired" && b.quantity > 0 && (
                              <button
                                type="button"
                                onClick={() => writeOffExpiredBatch(b)}
                                className="inline-flex items-center gap-1 rounded-lg border border-bad-border bg-bad-soft px-2 py-1 text-[10px] font-bold text-bad hover:opacity-90"
                              >
                                <AlertTriangle size={11} /> تسجيل تالف
                              </button>
                            )}
                            {b.source !== "inventory" && (
                              <button
                                type="button"
                                aria-label={`حذف دفعة ${b.tradeName}`}
                                onClick={() => persist({ ...state, drugBatches: state.drugBatches.filter((x) => x.id !== b.id) })}
                                className="p-1 text-bad hover:opacity-80"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {filteredBatches.length > 60 && (
                      <div className="text-center text-[11px] text-muted">
                        يُعرض أول 60 دفعة من أصل {filteredBatches.length}. استخدم البحث لتصفية النتائج.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="surface-card space-y-4 p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
                <Sparkles size={16} className="text-accent" /> محرك البدائل الذكي (المادة الفعالة)
              </h2>
              <p className="text-xs text-muted">يبحث تلقائياً في الدفعات اليدوية وأصناف المخزون المسجّلة لإظهار البدائل المتوفرة غير المنتهية مرتبة حسب FEFO.</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field label="المادة الفعالة (مثال: Amoxicillin)">
                  <input value={altQuery} onChange={(e) => setAltQuery(e.target.value)} placeholder="اكتب الاسم العلمي..." className={inputCls} />
                </Field>
                <Field label="التركيز (اختياري)">
                  <input value={altStrength} onChange={(e) => setAltStrength(e.target.value)} placeholder="500mg" className={inputCls} />
                </Field>
              </div>
              {altQuery.trim() ? (
                alternatives.length > 0 ? (
                  <div className="space-y-2">
                    {alternatives.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ok-border bg-ok-soft/50 p-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-navy-900">
                            <span>{a.tradeName}</span>
                            {a.strength && <span>— {a.strength}</span>}
                            {a.coldChain && <Badge tone="blue">ثلاجة</Badge>}
                            {a.source === "inventory" && <Badge tone="gray">المخزون</Badge>}
                          </div>
                          <div className="text-[11px] text-sub">{a.dosageForm} • {a.manufacturer || "—"} • {a.shelfLocation}</div>
                        </div>
                        <div className="text-end">
                          <div className="num font-extrabold text-ok">{money(a.unitPrice)}</div>
                          <div className="num text-[10px] text-muted">{a.quantity} {a.unit} • {a.expiryDate}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-warn-border bg-warn-soft p-4 text-center text-xs text-warn">
                    لا توجد بدائل متوفرة وسليمة الصلاحية لهذه المادة حالياً.
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                  أدخل المادة الفعالة أعلاه لاقتراح البدائل الفورية للمريض.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB: PHARMACY INSURANCE, DOSAGE LABEL & WHOLESALE BONUS           */}
      {/* ================================================================= */}
      {currentTab === "pharma_billing" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <ShieldCheck size={16} className="text-accent" /> حساب التأمين الطبي والآجل
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Field label="الدواء / الوصفة"><input value={insDrug} onChange={(e) => setInsDrug(e.target.value)} placeholder="وصفة طبية" className={inputCls} /></Field>
              <Field label="اسم المريض"><input value={insPatient} onChange={(e) => setInsPatient(e.target.value)} className={inputCls} /></Field>
              <Field label="ربط بحساب شركة التأمين (ذمم 1121)" className="sm:col-span-2">
                <select
                  value={insPartyId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setInsPartyId(id);
                    const found = customerParties.find((p) => p.id === id);
                    if (found) setInsComp(found.name);
                  }}
                  className={inputCls}
                >
                  <option value="">— بدون ربط (تسجيل يدوي) —</option>
                  {customerParties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <div className="mt-1 text-[10px] text-muted">
                  {selectedInsParty
                    ? `سيُرحَّل نصيب التأمين مباشرة على ذمم «${selectedInsParty.name}» (حساب 1121).`
                    : "عند اختيار حساب عميل/شركة تأمين يُرحَّل نصيب التأمين كذمة مدينة (1121) بدلاً من الصندوق (1101)."}
                </div>
              </Field>
              <Field label="اسم شركة التأمين / الجهة"><input value={insComp} onChange={(e) => setInsComp(e.target.value)} className={inputCls} /></Field>
              <Field label="إجمالي الفاتورة"><input type="number" min="0" value={insTotal} onChange={(e) => setInsTotal(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="نسبة تحمل المريض (%)" className="sm:col-span-2">
                <input type="number" min="0" max="100" value={insCopayPct} onChange={(e) => setInsCopayPct(e.target.value)} className={`${inputCls} num max-w-[160px]`} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <SummaryTile label={`تحمل المريض (${insSplit.patientCopayPct}%)`} value={money(insSplit.patientShare)} tone="ok" />
              <SummaryTile label="مطالبة شركة التأمين" value={money(insSplit.insuranceShare)} tone="blue" />
            </div>
            <Btn variant="primary" onClick={postInsuranceSale} className="btn-3d-primary w-full justify-center">
              <CheckCircle2 size={15} /> ترحيل قيد التأمين الطبي
            </Btn>
          </div>

          <div className="space-y-4">
            <div className="surface-card space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-navy-900">ملصق الجرعة الدوائية</h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={copyDosageLabel}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-surface-2"
                  >
                    <Copy size={12} /> نسخ
                  </button>
                  <button
                    type="button"
                    onClick={printDosageLabel}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-bold text-accent hover:bg-surface-2"
                  >
                    <Printer size={12} /> طباعة الملصق
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="اسم الدواء"><input value={lblDrug} onChange={(e) => setLblDrug(e.target.value)} className={`${inputCls} h-8 text-xs`} /></Field>
                <Field label="الجرعة"><input value={lblDose} onChange={(e) => setLblDose(e.target.value)} className={`${inputCls} h-8 text-xs`} /></Field>
                <Field label="كل (ساعة)"><input value={lblEvery} onChange={(e) => setLblEvery(e.target.value)} className={`${inputCls} num h-8 text-xs`} /></Field>
                <Field label="المدة (أيام)"><input value={lblDays} onChange={(e) => setLblDays(e.target.value)} className={`${inputCls} num h-8 text-xs`} /></Field>
                <Field label="التوقيت" className="col-span-2">
                  <select value={lblMeal} onChange={(e) => setLblMeal(e.target.value as typeof lblMeal)} className={`${inputCls} h-8 text-xs`}>
                    <option value="بعد الأكل">بعد الأكل</option>
                    <option value="قبل الأكل">قبل الأكل</option>
                    <option value="مع الأكل">مع الأكل</option>
                    <option value="عند اللزوم">عند اللزوم</option>
                  </select>
                </Field>
              </div>
              <div className="rounded-xl border border-dashed border-accent/40 bg-blue-soft/60 p-3 text-center text-xs font-extrabold text-navy-900">
                {dosageText}
              </div>
            </div>

            <div className="surface-card space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-navy-900">حاسبة البونص لمخازن الأدوية (الجملة)</h2>
                <Link
                  href="/purchases"
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-bold text-accent hover:bg-surface-2"
                >
                  <ShoppingCart size={12} /> تسجيل فاتورة توريد
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Field label="المشترى"><input type="number" min="0" value={bonPaid} onChange={(e) => setBonPaid(e.target.value)} className={`${inputCls} num h-8 text-xs`} /></Field>
                <Field label="المجاني (بونص)"><input type="number" min="0" value={bonFree} onChange={(e) => setBonFree(e.target.value)} className={`${inputCls} num h-8 text-xs`} /></Field>
                <Field label="سعر الوحدة"><input type="number" min="0" value={bonPrice} onChange={(e) => setBonPrice(e.target.value)} className={`${inputCls} num h-8 text-xs`} /></Field>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <SummaryTile label="إجمالي الكمية" value={`${bonSummary.totalQty}`} tone="blue" />
                <SummaryTile label="التكلفة الفعلية/وحدة" value={money(bonSummary.effectiveUnitCost)} tone="ok" />
                <SummaryTile label="نسبة الخصم الفعلي" value={`${bonSummary.discountPct}%`} tone="indigo" />
              </div>
            </div>
          </div>
          <div className="lg:col-span-2">
            <PharmacySafetyPanel companyId={activeCompanyId} companyName={company.name} today={today} toast={toast} />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB: CLINIC PATIENTS & QUEUE                                      */}
      {/* ================================================================= */}
      {currentTab === "clinic_queue" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Users size={16} className="text-emerald-600" /> الملف الإلكتروني للمرضى
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="اسم المريض"><input value={pName} onChange={(e) => setPName(e.target.value)} className={inputCls} /></Field>
              <Field label="العمر"><input type="number" min="0" value={pAge} onChange={(e) => setPAge(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الهاتف"><input value={pPhone} onChange={(e) => setPPhone(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الحساسية الدوائية"><input value={pAllergy} onChange={(e) => setPAllergy(e.target.value)} placeholder="مثال: البنسلين" className={inputCls} /></Field>
              <Field label="التاريخ المرضي والملاحظات" className="col-span-2"><input value={pHistory} onChange={(e) => setPHistory(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="primary" onClick={addPatient} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> حفظ ملف المريض
            </Btn>
            <div className="space-y-2 border-t border-line pt-3">
              {state.patients.map((p) => (
                <div key={p.id} className="rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{p.name} ({p.age} سنة)</span>
                    <span className="num text-[11px] text-muted">{p.phone || "—"}</span>
                  </div>
                  {p.allergies && <div className="mt-1 text-[11px] font-bold text-bad">⚠ حساسية: {p.allergies}</div>}
                  {p.history && <div className="mt-0.5 text-[11px] text-sub">{p.history}</div>}
                </div>
              ))}
              {state.patients.length === 0 && <div className="p-4 text-center text-xs text-muted">لا توجد ملفات مرضى مسجلة بعد.</div>}
            </div>
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Stethoscope size={16} className="text-accent" /> جدول المواعيد ودور الانتظار (Queue)
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="المريض"><input value={qPatient} onChange={(e) => setQPatient(e.target.value)} className={inputCls} /></Field>
              <Field label="الطبيب"><input value={qDoctor} onChange={(e) => setQDoctor(e.target.value)} className={inputCls} /></Field>
              <Field label="الخدمة / الكشفية"><input value={qService} onChange={(e) => setQService(e.target.value)} className={inputCls} /></Field>
              <Field label="الوقت / الرسوم">
                <div className="flex gap-1.5">
                  <input type="time" value={qTime} onChange={(e) => setQTime(e.target.value)} className={`${inputCls} w-28`} />
                  <input type="number" min="0" value={qFee} onChange={(e) => setQFee(e.target.value)} className={`${inputCls} num`} />
                </div>
              </Field>
            </div>
            <Btn variant="primary" onClick={addAppointment} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> إضافة إلى دور الانتظار
            </Btn>
            <div className="space-y-2 border-t border-line pt-3">
              {state.appointments.map((a) => {
                const st = queueMeta[a.status];
                return (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-navy-900">{a.patientName} — {a.serviceName}</div>
                      <div className="text-[11px] text-muted">{a.doctorName} • <span className="num">{a.timeSlot}</span> • <span className="num font-bold">{a.fee > 0 ? money(a.fee) : "مراجعة مجانية"}</span></div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Btn
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const pt = state.patients.find((p) => p.name === a.patientName);
                          const matchedDoc = emr.doctors.find((d) => d.name === a.doctorName);
                          setEmrPrefill({
                            patientId: pt?.id,
                            patientName: a.patientName,
                            patientPhone: pt?.phone,
                            doctorName: a.doctorName,
                            department: matchedDoc?.department,
                          });
                          setActiveTab("clinic_emr");
                        }}
                      >
                        فتح في EMR
                      </Btn>
                      <button type="button" onClick={() => cycleQueue(a.id)} className="shrink-0">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </button>
                    </div>
                  </div>
                );
              })}
              {state.appointments.length === 0 && <div className="p-4 text-center text-xs text-muted">دور الانتظار فارغ حالياً.</div>}
            </div>
          </div>
          <div className="lg:col-span-2">
            <ClinicCalendarAndFormsPanel state={state} companyName={company.name} today={today} toast={toast} />
          </div>
        </div>
      )}

      {currentTab === "clinic_emr" && (
        <IntegratedClinicEmrTab
          key={emrPrefill ? `${emrPrefill.patientId ?? emrPrefill.patientName}-${emrPrefill.department ?? ""}` : "emr-default"}
          companyId={activeCompanyId}
          companyName={company.name}
          emr={emr}
          patients={state.patients}
          persistEmr={persistEmr}
          today={today}
          prefill={emrPrefill}
          toast={toast}
        />
      )}

      {/* ================================================================= */}
      {/* TAB: CLINIC DOCTOR SPLITS & TREATMENT INSTALLMENTS                */}
      {/* ================================================================= */}
      {currentTab === "clinic_doctors" && (
        <div className="space-y-5">
          <DoctorCommissionsSettlementPanel
            emr={emr}
            persistEmr={persistEmr}
            parties={parties}
            baseCurrency={company.baseCurrency}
            today={today}
            money={money}
            submitEntry={submitEntry}
            toast={toast}
          />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <UserCheck size={16} className="text-accent" /> توزيع نسب الأطباء والترحيل المحاسبي
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="اسم الطبيب"><input value={docName} onChange={(e) => setDocName(e.target.value)} className={inputCls} /></Field>
              <Field label="الكشفية / الإجراء"><input value={docService} onChange={(e) => setDocService(e.target.value)} className={inputCls} /></Field>
              <Field label="قيمة الفاتورة"><input type="number" min="0" value={docFee} onChange={(e) => setDocFee(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="نسبة الطبيب (%)"><input type="number" min="0" max="100" value={docPct} onChange={(e) => setDocPct(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="طريقة الدفع" className="col-span-2">
                <select value={docPayMode} onChange={(e) => setDocPayMode(e.target.value as "cash" | "credit")} className={`${inputCls} max-w-[200px]`}>
                  <option value="cash">نقدي</option>
                  <option value="credit">آجل / تأمين</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <SummaryTile label="حصة الطبيب (للتصفية)" value={money(docSplit.doctorShare)} tone="amber" />
              <SummaryTile label="صافي حصة المركز" value={money(docSplit.clinicShare)} tone="ok" />
            </div>
            <Btn variant="primary" onClick={postDoctorRevenue} className="btn-3d-primary w-full justify-center">
              <CheckCircle2 size={15} /> ترحيل الكشفية وحصة الطبيب
            </Btn>
            {state.doctorSettlements.slice(0, 5).map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-surface-2/60 px-3 py-2 text-xs">
                <div><span className="font-bold text-navy-900">{d.doctorName}</span> <span className="text-[11px] text-muted">({d.serviceName} #{d.entryNo})</span></div>
                <span className="num font-bold text-warn">{money(d.doctorShare)}</span>
              </div>
            ))}
          </div>

          <div className="surface-card space-y-4 p-4 sm:p-5">
            <h2 className="text-sm font-extrabold text-navy-900">خطط العلاج المقسطة (الأسنان والتقويم)</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="اسم المريض"><input value={tpPatient} onChange={(e) => setTpPatient(e.target.value)} className={inputCls} /></Field>
              <Field label="عنوان الخطة"><input value={tpTitle} onChange={(e) => setTpTitle(e.target.value)} className={inputCls} /></Field>
              <Field label="إجمالي التكلفة"><input type="number" min="0" value={tpTotal} onChange={(e) => setTpTotal(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الدفعة الأولى"><input type="number" min="0" value={tpPaid} onChange={(e) => setTpPaid(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="عدد الجلسات" className="col-span-2"><input type="number" min="1" value={tpSessions} onChange={(e) => setTpSessions(e.target.value)} className={`${inputCls} num max-w-[140px]`} /></Field>
            </div>
            <Btn variant="primary" onClick={addTreatmentPlan} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> إنشاء خطة علاج مقسطة
            </Btn>
            <div className="space-y-2 border-t border-line pt-3">
              {state.treatmentPlans.map((tp) => {
                const prog = computeTreatmentPlanProgress(tp);
                return (
                  <div key={tp.id} className="space-y-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-navy-900">{tp.patientName} — {tp.planTitle}</span>
                      <Badge tone={prog.remaining <= 0 ? "green" : "amber"}>متبقي: {money(prog.remaining)}</Badge>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                      <div className="h-full bg-gradient-to-l from-emerald-500 to-teal-500" style={{ width: `${prog.progressPct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span className="num">جلسات: {tp.sessionsDone}/{tp.sessionsTotal} • مدفوع: {money(tp.paidAmount)}</span>
                      {prog.remaining > 0 && (
                        <button type="button" onClick={() => payPlanInstallment(tp.id, round2(prog.remaining / Math.max(1, tp.sessionsTotal - tp.sessionsDone)))}
                          className="rounded-full bg-accent-soft px-2.5 py-0.5 font-bold text-accent hover:bg-surface-3">
                          + تسجيل قسط جلسة
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB: LAB CATALOG, PACKAGES & REAGENTS                             */}
      {/* ================================================================= */}
      {currentTab === "lab_catalog" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <FlaskConical size={16} className="text-accent" /> كتالوج الفحوصات والقيم المرجعية
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <Field label="اسم التحليل"><input value={ltName} onChange={(e) => setLtName(e.target.value)} placeholder="CBC" className={inputCls} /></Field>
              <Field label="السعر"><input type="number" min="0" value={ltPrice} onChange={(e) => setLtPrice(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الطبيعي (ذكر)"><input value={ltMale} onChange={(e) => setLtMale(e.target.value)} className={inputCls} /></Field>
              <Field label="الطبيعي (أنثى)"><input value={ltFemale} onChange={(e) => setLtFemale(e.target.value)} className={inputCls} /></Field>
              <Field label="الطبيعي (طفل)"><input value={ltChild} onChange={(e) => setLtChild(e.target.value)} className={inputCls} /></Field>
              <Field label="المحلول المستهلك"><input value={ltReagent} onChange={(e) => setLtReagent(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="primary" onClick={addLabTest} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> إضافة تحليل
            </Btn>
            {state.labTests.map((t) => (
              <div key={t.id} className="rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                <div className="flex justify-between font-bold text-navy-900"><span>{t.name}</span><span className="num text-accent">{money(t.price)}</span></div>
                <div className="mt-1 text-[11px] text-muted">ذكر: {t.maleRange} • أنثى: {t.femaleRange} • طفل: {t.childRange}</div>
              </div>
            ))}
          </div>

          <div className="space-y-4">
            <div className="surface-card space-y-3 p-4 sm:p-5">
              <h2 className="text-sm font-extrabold text-navy-900">باقات التحاليل المخفضة</h2>
              <div className="grid grid-cols-2 gap-2">
                <Field label="اسم الباقة" className="col-span-2"><input value={lpName} onChange={(e) => setLpName(e.target.value)} className={inputCls} /></Field>
                <Field label="الفحوصات المشمولة" className="col-span-2"><input value={lpTests} onChange={(e) => setLpTests(e.target.value)} className={inputCls} /></Field>
                <Field label="مجموع الفردي"><input type="number" min="0" value={lpIndTotal} onChange={(e) => setLpIndTotal(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="سعر الباقة"><input type="number" min="0" value={lpPkgPrice} onChange={(e) => setLpPkgPrice(e.target.value)} className={`${inputCls} num`} /></Field>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-ok-soft px-3 py-2 text-xs font-bold text-ok">
                <span>وفر المريض: {money(lpSummary.savings)}</span>
                <span className="num">{lpSummary.savingsPct}% خصم</span>
              </div>
              <Btn variant="primary" onClick={addLabPackage} className="btn-3d-primary w-full justify-center">حفظ الباقة</Btn>
            </div>

            <div className="surface-card space-y-3 p-4 sm:p-5">
              <h2 className="text-sm font-extrabold text-navy-900">مراقبة المحاليل والكواشف (Reagents)</h2>
              <div className="grid grid-cols-2 gap-2">
                <Field label="اسم المحلول"><input value={rgName} onChange={(e) => setRgName(e.target.value)} className={inputCls} /></Field>
                <Field label="تاريخ الانتهاء"><input type="date" value={rgExp} onChange={(e) => setRgExp(e.target.value)} className={inputCls} /></Field>
                <Field label="الرصيد الحالي"><input type="number" min="0" value={rgQty} onChange={(e) => setRgQty(e.target.value)} className={`${inputCls} num`} /></Field>
                <Field label="حد التنبيه"><input type="number" min="0" value={rgMin} onChange={(e) => setRgMin(e.target.value)} className={`${inputCls} num`} /></Field>
              </div>
              <Btn variant="primary" onClick={addReagent} className="btn-3d-primary w-full justify-center"><Plus size={14} /> تسجيل محلول</Btn>
              {state.reagents.map((r) => {
                const low = r.quantity <= r.minQty;
                const exp = classifyExpiryStatus(r.expiryDate, today);
                return (
                  <div key={r.id} className="flex items-center justify-between rounded-xl bg-surface-2/50 px-3 py-2 text-xs">
                    <span className="font-bold text-navy-900">{r.name} ({r.quantity} {r.unit})</span>
                    <Badge tone={exp.status === "expired" || low ? "red" : exp.status === "expiring_soon" ? "amber" : "green"}>
                      {exp.status === "expired" ? "منتهي" : low ? "رصيد منخفض" : r.expiryDate}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB: LAB SAMPLES & REFERRALS                                      */}
      {/* ================================================================= */}
      {currentTab === "lab_samples" && (
        <div className="space-y-4">
          {pendingEmrLabOrders.length > 0 && (
            <div className="surface-card space-y-2 border border-blue-200 bg-blue-50/50 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-extrabold text-blue-900">
                <FlaskConical size={15} /> طلبات تحاليل واردة من العيادات ({pendingEmrLabOrders.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {pendingEmrLabOrders.map(({ order, visit }) => (
                  <div key={order.id} className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 py-1.5">
                    <div>
                      <span className="font-extrabold text-navy-900">{visit?.patientName || "مراجع"}</span>
                      <span className="mr-1.5 text-muted">— {order.details.title}</span>
                    </div>
                    <Btn size="sm" variant="primary" onClick={() => acceptClinicLabOrder(order.id)}>
                      <Plus size={12} /> سحب للطابور
                    </Btn>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="text-sm font-extrabold text-navy-900">استلام عينة وحساب نسبة الإحالة</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="اسم المراجع"><input value={smPatient} onChange={(e) => setSmPatient(e.target.value)} className={inputCls} /></Field>
              <Field label="رقم الواتساب"><input value={smPhone} onChange={(e) => setSmPhone(e.target.value)} placeholder="9677..." className={`${inputCls} num`} /></Field>
              <Field label="التحليل / الباقة"><input value={smTest} onChange={(e) => setSmTest(e.target.value)} className={inputCls} /></Field>
              <Field label="الطبيب المحول"><input value={smDoc} onChange={(e) => setSmDoc(e.target.value)} className={inputCls} /></Field>
              <Field label="الرسوم"><input type="number" min="0" value={smFee} onChange={(e) => setSmFee(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="نسبة الإحالة (%)"><input type="number" min="0" max="100" value={refPct} onChange={(e) => setRefPct(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <SummaryTile label="عمولة الطبيب المحول" value={money(refCalc.referralShare)} tone="amber" />
              <SummaryTile label="صافي المختبر" value={money(refCalc.labNet)} tone="ok" />
            </div>
            <Btn variant="primary" onClick={addLabSample} className="btn-3d-primary w-full justify-center">
              <Plus size={15} /> تسجيل عينة جديدة
            </Btn>
          </div>

          <div className="surface-card space-y-2.5 p-4 sm:p-5">
            <h3 className="text-sm font-extrabold text-navy-900">تتبع العينات وإشعار واتساب ({state.labSamples.length})</h3>
            {state.labSamples.map((s) => {
              const st = sampleMeta[s.status];
              const wa = s.phone ? buildWhatsAppUrl(s.phone, `مرحباً ${s.patientName}، نتيجة تحليل (${s.testOrPackage}) ${s.status === "ready" ? "جاهزة الآن للاستلام." : "قيد المعالجة."}`) : null;
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-navy-900">{s.patientName} — {s.testOrPackage}</div>
                    <div className="text-[11px] text-muted">{s.date} • {s.referringDoctor || "مباشر"} • <span className="num">{money(s.fee)}</span></div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {wa && (
                      <a href={wa} target="_blank" rel="noreferrer" className="grid h-7 w-7 place-items-center rounded-full bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25" aria-label="إرسال عبر واتساب">
                        <MessageCircle size={13} />
                      </a>
                    )}
                    <button type="button" onClick={() => cycleSample(s.id)}><Badge tone={st.tone}>{st.label}</Badge></button>
                  </div>
                </div>
              );
            })}
            {state.labSamples.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد عينات مسجلة حالياً.</div>}
          </div>
          </div>
          <LabResultsAndBarcodePanel companyId={activeCompanyId} companyName={company.name} today={today} toast={toast} />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB: OPTICAL RX (OD/OS) & WORKSHOP ORDERS                         */}
      {/* ================================================================= */}
      {currentTab === "optical" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Glasses size={16} className="text-accent" /> سجل مقاسات النظر (الوصفة الطبية OD/OS)
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <Field label="اسم العميل"><input value={rxName} onChange={(e) => setRxName(e.target.value)} className={inputCls} /></Field>
              <Field label="الهاتف"><input value={rxPhone} onChange={(e) => setRxPhone(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="PD (مم)"><input value={rxPd} onChange={(e) => setRxPd(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-2.5 space-y-2 text-xs">
              <div className="font-bold text-navy-900">العين اليمنى (OD)</div>
              <div className="grid grid-cols-4 gap-1.5">
                <input value={odSph} onChange={(e) => setOdSph(e.target.value)} placeholder="SPH" className={`${inputCls} num h-8 text-xs`} />
                <input value={odCyl} onChange={(e) => setOdCyl(e.target.value)} placeholder="CYL" className={`${inputCls} num h-8 text-xs`} />
                <input value={odAxis} onChange={(e) => setOdAxis(e.target.value)} placeholder="AXIS" className={`${inputCls} num h-8 text-xs`} />
                <input value={odAdd} onChange={(e) => setOdAdd(e.target.value)} placeholder="ADD" className={`${inputCls} num h-8 text-xs`} />
              </div>
              <div className="font-bold text-navy-900 pt-1">العين اليسرى (OS)</div>
              <div className="grid grid-cols-4 gap-1.5">
                <input value={osSph} onChange={(e) => setOsSph(e.target.value)} placeholder="SPH" className={`${inputCls} num h-8 text-xs`} />
                <input value={osCyl} onChange={(e) => setOsCyl(e.target.value)} placeholder="CYL" className={`${inputCls} num h-8 text-xs`} />
                <input value={osAxis} onChange={(e) => setOsAxis(e.target.value)} placeholder="AXIS" className={`${inputCls} num h-8 text-xs`} />
                <input value={osAdd} onChange={(e) => setOsAdd(e.target.value)} placeholder="ADD" className={`${inputCls} num h-8 text-xs`} />
              </div>
            </div>
            <Field label="ملاحظات / عدسات لاصقة"><input value={rxNotes} onChange={(e) => setRxNotes(e.target.value)} className={inputCls} /></Field>
            <Btn variant="primary" onClick={addOpticalRx} className="btn-3d-primary w-full justify-center"><Plus size={15} /> حفظ وصفة النظر</Btn>
            {state.opticalRx.map((r) => (
              <div key={r.id} className="rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                <div className="flex justify-between font-bold text-navy-900"><span>{r.customerName}</span><span className="num text-muted">PD: {r.pd}</span></div>
                <div className="num mt-1 text-[11px] text-sub">OD: {formatRxEyeSummary(r.od)}</div>
                <div className="num text-[11px] text-sub">OS: {formatRxEyeSummary(r.os)}</div>
              </div>
            ))}
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="text-sm font-extrabold text-navy-900">أوامر التفصيل والورشة والعربون</h2>
            <div className="grid grid-cols-2 gap-2">
              <Field label="اسم العميل"><input value={opCust} onChange={(e) => setOpCust(e.target.value)} className={inputCls} /></Field>
              <Field label="تاريخ التسليم المتوقع"><input type="date" value={opDelivery} onChange={(e) => setOpDelivery(e.target.value)} className={inputCls} /></Field>
              <Field label="الإطار"><input value={opFrame} onChange={(e) => setOpFrame(e.target.value)} className={inputCls} /></Field>
              <Field label="العدسة"><input value={opLens} onChange={(e) => setOpLens(e.target.value)} className={inputCls} /></Field>
              <Field label="الطبقة الحامية" className="col-span-2"><input value={opCoat} onChange={(e) => setOpCoat(e.target.value)} className={inputCls} /></Field>
              <Field label="الإجمالي"><input type="number" min="0" value={opTotal} onChange={(e) => setOpTotal(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="العربون المدفوع"><input type="number" min="0" value={opDeposit} onChange={(e) => setOpDeposit(e.target.value)} className={`${inputCls} num`} /></Field>
            </div>
            <Btn variant="primary" onClick={addOpticalOrder} className="btn-3d-primary w-full justify-center"><Plus size={15} /> تسجيل أمر تفصيل</Btn>
            {state.opticalOrders.map((o) => {
              const st = optMeta[o.status];
              const rem = computeOpticalOrderBalance(o.totalAmount, o.deposit);
              return (
                <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-navy-900">{o.customerName} — {o.frameDesc}</div>
                    <div className="text-[11px] text-muted">{o.lensDesc} • المتبقي: <span className="num font-bold">{money(rem)}</span> • {o.expectedDelivery}</div>
                  </div>
                  <button type="button" onClick={() => cycleOpticalStatus(o.id)}><Badge tone={st.tone}>{st.label}</Badge></button>
                </div>
              );
            })}
          </div>
          <div className="lg:col-span-2">
            <OpticalWorkshopPanel companyId={activeCompanyId} companyName={company.name} today={today} toast={toast} />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB: MEDICAL & VET SUPPLIES (COLD CHAIN + SERIAL/WARRANTY)        */}
      {/* ================================================================= */}
      {currentTab === "supplies" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Snowflake size={16} className="text-blue-600" /> المستهلكات واللقاحات (سلسلة التبريد)
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <Field label="اسم المستلزم / اللقاح"><input value={sbName} onChange={(e) => setSbName(e.target.value)} className={inputCls} /></Field>
              <Field label="رقم التشغيلة"><input value={sbBatch} onChange={(e) => setSbBatch(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="تاريخ الانتهاء"><input type="date" value={sbExp} onChange={(e) => setSbExp(e.target.value)} className={inputCls} /></Field>
              <Field label="شروط التخزين">
                <select value={sbStorage} onChange={(e) => setSbStorage(e.target.value as StorageMode)} className={inputCls}>
                  <option value="chilled_2_8">تبريد 2°–8°م (لقاحات)</option>
                  <option value="frozen_20">مجمد -20°م</option>
                  <option value="room">تخزين عادي</option>
                </select>
              </Field>
              <Field label="الكمية"><input type="number" min="0" value={sbQty} onChange={(e) => setSbQty(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="الوحدة"><input value={sbUnit} onChange={(e) => setSbUnit(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="primary" onClick={addSupplyBatch} className="btn-3d-primary w-full justify-center"><Plus size={15} /> إضافة دفعة مستلزمات</Btn>
            {state.supplyBatches.map((s) => {
              const exp = classifyExpiryStatus(s.expiryDate, today);
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                  <div>
                    <div className="font-bold text-navy-900">{s.name} ({s.quantity} {s.unit})</div>
                    <div className="text-[11px] text-muted">{STORAGE_MODE_LABELS[s.storageMode]} • تشغيلة: <span className="num">{s.batchNo}</span></div>
                  </div>
                  <Badge tone={exp.status === "expired" ? "red" : exp.status === "expiring_soon" ? "amber" : s.storageMode !== "room" ? "blue" : "green"}>
                    {exp.status === "expired" ? "منتهي" : s.expiryDate}
                  </Badge>
                </div>
              );
            })}
          </div>

          <div className="surface-card space-y-3 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Cpu size={16} className="text-accent" /> الأجهزة الطبية والبيطرية (الضمان والمعايرة)
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <Field label="اسم الجهاز"><input value={dvName} onChange={(e) => setDvName(e.target.value)} placeholder="جهاز ضغط رقمي" className={inputCls} /></Field>
              <Field label="الماركة"><input value={dvBrand} onChange={(e) => setDvBrand(e.target.value)} className={inputCls} /></Field>
              <Field label="الرقم التسلسلي (Serial)"><input value={dvSerial} onChange={(e) => setDvSerial(e.target.value)} className={`${inputCls} num`} /></Field>
              <Field label="العميل / المستشفى / المزرعة"><input value={dvClient} onChange={(e) => setDvClient(e.target.value)} className={inputCls} /></Field>
              <Field label="انتهاء الضمان"><input type="date" value={dvWarranty} onChange={(e) => setDvWarranty(e.target.value)} className={inputCls} /></Field>
              <Field label="موعد المعايرة القادم"><input type="date" value={dvCalib} onChange={(e) => setDvCalib(e.target.value)} className={inputCls} /></Field>
            </div>
            <Btn variant="primary" onClick={addDevice} className="btn-3d-primary w-full justify-center"><Plus size={15} /> تسجيل جهاز بالضمان</Btn>
            {state.devices.map((d) => {
              const w = classifyWarrantyStatus(d.warrantyEnd, today);
              return (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs">
                  <div>
                    <div className="font-bold text-navy-900">{d.deviceName} <span className="num text-[11px] text-muted">({d.serialNo})</span></div>
                    <div className="text-[11px] text-muted">{d.clientName || d.brand || "—"} • معايرة: <span className="num">{d.nextCalibration}</span></div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={w.status === "expired" ? "red" : w.status === "expiring_soon" ? "amber" : "green"}>
                      {w.status === "expired" ? "ضمان منتهي" : `ضمان: ${d.warrantyEnd}`}
                    </Badge>
                    <button type="button" onClick={() => toggleDeviceStatus(d.id)}>
                      <Badge tone={d.status === "active" ? "blue" : "amber"}>
                        {d.status === "active" ? "يعمل" : "صيانة"}
                      </Badge>
                    </button>
                  </div>
                </div>
              );
            })}
            {state.devices.length === 0 && (
              <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                <AlertTriangle size={14} className="mx-auto mb-1 text-muted" />
                سجّل الأجهزة الطبية لتتبع الرقم التسلسلي والضمان ومواعيد المعايرة.
              </div>
            )}
          </div>
          <div className="lg:col-span-2">
            <MedicalSuppliesProPanel companyId={activeCompanyId} today={today} toast={toast} />
          </div>
        </div>
      )}

      {currentTab === "patient_file" && (
        <>
          <HealthPrintAndPatientPanel
            companyId={activeCompanyId}
            state={state}
            entries={entries}
            companyName={company.name}
            today={today}
            money={money}
          />
          <PatientTimelinePanel companyId={activeCompanyId} state={state} emr={emr} />
        </>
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
