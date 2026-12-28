"use client";

import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Boxes, FilePlus2, FileSignature, Printer } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Modal, inputCls, printModal } from "@/components/ui/ui";
import { localISODate } from "@/lib/format";
import {
  archiveSectorDoc,
  type ArchiveSectorKey,
  type ArchivedPrintDocument,
} from "@/lib/print-archive";
import { applySectorStockMoves } from "@/lib/sector-inventory-bridge";
import { ArchivedDocPreviewBody, PrintArchiveSection } from "./PrintArchiveSection";
import { ContractsStudio } from "./ContractsStudio";

export interface SectorDocTemplateOption {
  title: string;
  subtitle: string;
  fieldLabels: [string, string, string];
  signatureRight: string;
}

const SECTOR_DOC_TEMPLATES: Record<ArchiveSectorKey, SectorDocTemplateOption[]> = {
  retail: [
    { title: "محضر تصفية دورة يومية", subtitle: "قطاع التجزئة والغذائيات", fieldLabels: ["المورد / السوق", "طريقة التصفية", "عدد الوحدات / الوزن"], signatureRight: "توقيع المورد / المندوب: ______________" },
    { title: "محضر تالف وهالك مخزني", subtitle: "تسوية صلاحية وجودة", fieldLabels: ["الصنف المتأثر", "الكمية التالفة", "سبب التلف"], signatureRight: "توقيع أمين المخزن: ______________" },
    { title: "إيصال حجز مخابز وحلويات", subtitle: "طلب مسبق ومواعيد تسليم", fieldLabels: ["نوع الطلب", "تاريخ وموعد التسليم", "العربون المدفوع"], signatureRight: "توقيع العميل: ______________" },
  ],
  stations: [
    { title: "فاتورة قراءة عداد (مياه / كهرباء)", subtitle: "قطاع المحطات والطاقة والمياه", fieldLabels: ["رقم العداد / الخط", "القراءة السابقة ← الحالية", "الاستهلاك الصافي"], signatureRight: "توقيع المشترك: ______________" },
    { title: "بون صرف وقود / ديزل", subtitle: "محطة وقود — آجل / عهدة", fieldLabels: ["المركبة / الجهة", "نوع الوقود", "الكمية باللتر"], signatureRight: "توقيع السائق / المستلم: ______________" },
    { title: "شهادة ضمان منظومة طاقة شمسية", subtitle: "ألواح / بطاريات / إنفرتر", fieldLabels: ["الرقم التسلسلي (SN)", "مدة الضمان", "القدرة / النوع"], signatureRight: "توقيع العميل: ______________" },
    { title: "إيصال استلام بطاريات سكراب (رجيع)", subtitle: "مقاصة واسترجاع", fieldLabels: ["النوع والسعة", "العدد / الوزن", "قيمة الخصم / التقييم"], signatureRight: "توقيع المسلّم: ______________" },
  ],
  auto: [
    { title: "كرت صيانة واستلام مركبة", subtitle: "قطاع السيارات والنقل والورش", fieldLabels: ["المركبة / اللوحة", "الأعمال المطلوبة والقطع", "الفني المسؤول"], signatureRight: "توقيع صاحب المركبة: ______________" },
    { title: "عقد بيع / تأجير سيارة", subtitle: "معرض السيارات والأقساط", fieldLabels: ["الموديل / رقم الشاصي", "الدفعة الأولى / التأمين", "الأقساط / المدة"], signatureRight: "توقيع المشتري / المستأجر: ______________" },
    { title: "بوليصة شحن ونقل بضائع", subtitle: "تصفية رحلات ونقل", fieldLabels: ["خط السير (من ← إلى)", "المرسل إليه", "الأجرة / الحمولة"], signatureRight: "توقيع السائق / المستلم: ______________" },
  ],
  fashion: [
    { title: "كرت قياسات وأمر خياطة", subtitle: "قطاع الأزياء والمستلزمات الشخصية", fieldLabels: ["نوع التفصيل والقماش", "القياسات الأساسية", "موعد البروفة / التسليم"], signatureRight: "توقيع العميل: ______________" },
    { title: "إيصال بيع / شراء ذهب رسمي", subtitle: "عيار / وزن / مصنعية", fieldLabels: ["العيار والوصف", "الوزن بالجرام", "سعر الجرام + المصنعية"], signatureRight: "توقيع العميل: ______________" },
    { title: "إشعار استبدال أو مرتجع متغير", subtitle: "مقاس × لون / باركود", fieldLabels: ["المتغير المستبدل", "المتغير البديل", "فارق السعر"], signatureRight: "توقيع العميل: ______________" },
  ],
  tech: [
    { title: "كرت استلام وصيانة جهاز", subtitle: "الجوالات والكمبيوتر والإلكترونيات", fieldLabels: ["الموديل / IMEI / SN", "العطل المبلّغ عنه", "التكلفة التقديرية"], signatureRight: "توقيع العميل: ______________" },
    { title: "شهادة ضمان جهاز بالسيريال", subtitle: "مبيعات رسمية وموثقة", fieldLabels: ["الجهاز / المواصفات", "الرقم التسلسلي / IMEI", "مدة الضمان"], signatureRight: "توقيع المستلم: ______________" },
    { title: "عرض سعر تجميعة كمبيوتر (PC)", subtitle: "مواصفات وضمان لكل قطعة", fieldLabels: ["المعالج واللوحة", "الذاكرة والتخزين", "كرت الشاشة / الباور"], signatureRight: "توقيع المشتري: ______________" },
  ],
  furniture: [
    { title: "عقد طلبية تفصيل أثاث بالأبعاد", subtitle: "قطاع الأثاث والأجهزة المنزلية", fieldLabels: ["الموديل / الخامة واللون", "الأبعاد (ط×ع×ا)", "موعد التسليم / العربون"], signatureRight: "توقيع العميل: ______________" },
    { title: "شهادة ضمان وإيصال توصيل وتركيب", subtitle: "أجهزة كهربائية ومنزلية", fieldLabels: ["الجهاز / السيريال", "فترة الضمان", "العنوان وتاريخ التركيب"], signatureRight: "توقيع العميل عند الاستلام: ______________" },
    { title: "سند تفكيك طقم منزلي إلى قطع", subtitle: "تسوية مخزنية للأدوات المنزلية", fieldLabels: ["الطقم الأصلي", "القطع الناتجة", "العدد الفعلي"], signatureRight: "توقيع أمين المخزن: ______________" },
  ],
  agri: [
    { title: "كشف دلالة وتصفية حراج زراعي", subtitle: "قطاع الزراعة والثروة الحيوانية", fieldLabels: ["نوع المحصول / المواشي", "إجمالي البيع والعمولة", "النقل ورسوم السوق"], signatureRight: "توقيع المزارع / المالك: ______________" },
    { title: "سند عهدة صناديق وعبوات", subtitle: "تسليم واسترجاع", fieldLabels: ["نوع الصندوق / العبوة", "العدد المسلّم", "الرصيد المتبقي"], signatureRight: "توقيع المستلم: ______________" },
    { title: "سند جدولة دين موسمي", subtitle: "مستلزمات وبذور ومبيدات", fieldLabels: ["اسم الموسم", "تاريخ الاستحقاق", "الرصيد المتبقي"], signatureRight: "توقيع المزارع: ______________" },
  ],
  services: [
    { title: "عقد إيجار وسند تحصيل عقاري", subtitle: "إدارة الأملاك والعقارات", fieldLabels: ["الوحدة / العقار", "الفترة الإيجارية", "المبلغ والعمولة"], signatureRight: "توقيع المستأجر: ______________" },
    { title: "سند رسوم دراسية / قسط طالب", subtitle: "المدارس والمعاهد الخاصة", fieldLabels: ["الصف / الدورة", "ولي الأمر", "المتبقي بعد السداد"], signatureRight: "توقيع ولي الأمر: ______________" },
    { title: "تذكرة استلام مغسلة (ملابس / سيارات)", subtitle: "متابعة التجهيز والتسليم", fieldLabels: ["نوع الخدمة والقطع", "موعد الجاهزية", "حالة الدفع"], signatureRight: "توقيع العميل: ______________" },
    { title: "محضر تصفية عهدة مندوب", subtitle: "سيارة المندوب ومبيعات الفان", fieldLabels: ["اسم المندوب / السيارة", "المبيعات النقدية والآجلة", "قيمة البضاعة المرتجعة"], signatureRight: "توقيع المندوب: ______________" },
  ],
  construction: [
    { title: "عقد توريد مواد بناء على دفعات", subtitle: "المقاولات ومواد البناء", fieldLabels: ["المادة والمواصفات", "عنوان الموقع / المشروع", "صلاحية حجز السعر"], signatureRight: "توقيع العميل / المقاول: ______________" },
    { title: "سند تسليم دفعة جزئية من الموقع", subtitle: "إسمنت / حديد / كري", fieldLabels: ["رقم الطلب", "الكمية المسلّمة / المتبقي", "رقم اللوحة / السائق"], signatureRight: "توقيع المستلم بالموقع: ______________" },
  ],
  health: [
    { title: "نموذج موافقة مستنيرة على إجراء طبي", subtitle: "العيادات والأسنان والتجميل", fieldLabels: ["نوع الإجراء / الجلسات", "الطبيب المسؤول", "التحسس / ملاحظات طبية"], signatureRight: "توقيع المريض / ولي الأمر: ______________" },
    { title: "تقرير وشهادة إجازة مرضية", subtitle: "إثبات مراجعة وراحة طبية", fieldLabels: ["التشخيص المختصر", "مدة الراحة الطبية", "الفترة (من ← إلى)"], signatureRight: "توقيع وختم الطبيب: ______________" },
  ],
};

interface Props {
  sector: ArchiveSectorKey;
  title?: string;
  templatesOverride?: SectorDocTemplateOption[];
}

export function SectorStockAndDocsBar({ sector, title, templatesOverride }: Props) {
  const { activeCompanyId, businessProfile, company, items, updateItem, money, toast } = useApp();
  const showStockBridge = Boolean(businessProfile.features.inventory);
  const today = useMemo(() => localISODate(), []);
  const templates = templatesOverride && templatesOverride.length > 0 ? templatesOverride : SECTOR_DOC_TEMPLATES[sector];

  // Stock bridge state
  const activeItems = useMemo(() => items.filter((i) => i.active !== false), [items]);
  const [itemCode, setItemCode] = useState("");
  const [moveDir, setMoveDir] = useState<"out" | "in">("out");
  const [moveQty, setMoveQty] = useState("1");
  const [moveReason, setMoveReason] = useState("");

  // Official doc issuer state
  const [tplIdx, setTplIdx] = useState(0);
  const [subject, setSubject] = useState("");
  const [f1, setF1] = useState("");
  const [f2, setF2] = useState("");
  const [f3, setF3] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [previewDoc, setPreviewDoc] = useState<ArchivedPrintDocument | null>(null);
  const [contractsOpen, setContractsOpen] = useState(false);

  const safeTplIdx = tplIdx < templates.length ? tplIdx : 0;
  const selectedTpl = templates[safeTplIdx] ?? templates[0];
  const selectedItem = activeItems.find((i) => i.code === itemCode) ?? activeItems[0] ?? null;

  const applyStockMove = () => {
    if (!selectedItem) {
      toast("warn", "لا توجد أصناف نشطة في المخزون.");
      return;
    }
    const q = Math.abs(Number(moveQty) || 0);
    if (q <= 0) {
      toast("warn", "أدخل كمية صحيحة أكبر من صفر.");
      return;
    }
    const delta = moveDir === "out" ? -q : q;
    const res = applySectorStockMoves(items, updateItem, [
      { code: selectedItem.code, delta, label: moveReason.trim() || undefined },
    ]);
    if (res.errors.length > 0) {
      toast("error", res.errors[0]);
      return;
    }
    setMoveQty("1");
    setMoveReason("");
    toast("success", `تم تحديث رصيد المخزون: ${res.summaryAr}`);
  };

  const issueOfficialDoc = () => {
    if (!subject.trim()) {
      toast("warn", "أدخل اسم العميل أو الطرف أو المرجع.");
      return;
    }
    const fields = [
      { label: selectedTpl.fieldLabels[0], value: f1.trim() || "—" },
      { label: selectedTpl.fieldLabels[1], value: f2.trim() || "—" },
      { label: selectedTpl.fieldLabels[2], value: f3.trim() || "—" },
    ];
    const amtNum = Number(amount) || 0;
    const doc = archiveSectorDoc(activeCompanyId, {
      companyName: company.name,
      date: today,
      subjectName: subject.trim(),
      data: {
        sector,
        docTitle: selectedTpl.title,
        subtitle: selectedTpl.subtitle,
        fields,
        totalLabel: amtNum > 0 ? "إجمالي المبلغ" : undefined,
        totalValue: amtNum > 0 ? money(amtNum) : undefined,
        notes: notes.trim() || undefined,
        signatureRight: selectedTpl.signatureRight,
      },
    });
    setPreviewDoc(doc);
    setSubject("");
    setF1("");
    setF2("");
    setF3("");
    setAmount("");
    setNotes("");
    toast("success", `تم إصدار وأرشفة «${selectedTpl.title}» برقم ${doc.refNo}.`);
  };

  return (
    <div className="mt-6 space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Live Stock Adjustment Bridge */}
        {showStockBridge && (
        <section className="surface-card space-y-3 p-4 sm:p-5 xl:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <Boxes size={16} className="text-emerald-600" />
              تحديث المخزون الفعلي للقطاع
            </h3>
            {selectedItem && (
              <Badge tone={selectedItem.stock > 0 ? "green" : "red"}>
                الرصيد: {selectedItem.stock} {selectedItem.unit}
              </Badge>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="الصنف من المخزون" className="sm:col-span-2">
              <select
                value={selectedItem?.code ?? ""}
                onChange={(e) => setItemCode(e.target.value)}
                className={inputCls}
              >
                {activeItems.length === 0 && <option value="">لا توجد أصناف</option>}
                {activeItems.map((it) => (
                  <option key={it.code} value={it.code}>
                    {it.name} ({it.stock} {it.unit})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="نوع الحركة">
              <select
                value={moveDir}
                onChange={(e) => setMoveDir(e.target.value as "out" | "in")}
                className={inputCls}
              >
                <option value="out">صرف / خصم (−)</option>
                <option value="in">إضافة / توريد (+)</option>
              </select>
            </Field>
            <Field label="الكمية">
              <input
                type="number"
                min="0"
                step="any"
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                className={`${inputCls} num font-bold`}
              />
            </Field>
            <Field label="السبب / المرجع" className="sm:col-span-2">
              <input
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="مثال: صرف خامات / استرجاع / تفكيك..."
                className={inputCls}
              />
            </Field>
          </div>
          <Btn variant="primary" className="w-full justify-center" onClick={applyStockMove}>
            {moveDir === "out" ? <ArrowUpRight size={15} /> : <ArrowDownLeft size={15} />}
            {moveDir === "out" ? "خصم الكمية من المخزون الفعلي" : "إضافة الكمية للمخزون الفعلي"}
          </Btn>
        </section>
        )}

        {/* Official Sector Document Issuer */}
        <section className={`surface-card space-y-3 p-4 sm:p-5 ${showStockBridge ? "xl:col-span-7" : "xl:col-span-12"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-navy-900">
              <FilePlus2 size={16} className="text-blue-600" />
              إصدار وأرشفة سند تشغيلي رسمي
            </h3>
            <Btn size="sm" onClick={() => setContractsOpen(true)} className="whitespace-nowrap shrink-0">
              <FileSignature size={14} /> عقود وشهادات متخصصة
            </Btn>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="نوع السند الرسمي">
              <select
                value={safeTplIdx}
                onChange={(e) => setTplIdx(Number(e.target.value))}
                className={inputCls}
              >
                {templates.map((t, i) => (
                  <option key={t.title} value={i}>{t.title}</option>
                ))}
              </select>
            </Field>
            <Field label="اسم العميل / الطرف / المرجع *">
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="الاسم أو رقم الطلب..."
                className={inputCls}
              />
            </Field>
            <Field label={selectedTpl.fieldLabels[0]}>
              <input value={f1} onChange={(e) => setF1(e.target.value)} className={inputCls} />
            </Field>
            <Field label={selectedTpl.fieldLabels[1]}>
              <input value={f2} onChange={(e) => setF2(e.target.value)} className={inputCls} />
            </Field>
            <Field label={selectedTpl.fieldLabels[2]}>
              <input value={f3} onChange={(e) => setF3(e.target.value)} className={inputCls} />
            </Field>
            <Field label="المبلغ (اختياري)">
              <input
                type="number"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${inputCls} num font-bold`}
                placeholder="0"
              />
            </Field>
            <Field label="ملاحظات وشروط إضافية" className="sm:col-span-2">
              <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
            </Field>
          </div>
          <Btn variant="primary" className="btn-3d-primary w-full justify-center" onClick={issueOfficialDoc}>
            <Printer size={15} /> إصدار السند وأرشفته ومعاينة الطباعة
          </Btn>
        </section>
      </div>

      <PrintArchiveSection
        companyId={activeCompanyId}
        allowedKinds={["sector_doc"]}
        sectorFilter={sector}
        title={title || "أرشيف السندات والمستندات الرسمية القابلة لإعادة الطباعة"}
        emptyHint="لا توجد سندات مؤرشفة لهذا القطاع بعد — استخدم النموذج أعلاه لإصدار أول سند رسمي وحفظه لإعادة الطباعة."
      />

      {previewDoc && (
        <Modal
          onClose={() => setPreviewDoc(null)}
          size="md"
          title={`${previewDoc.payload.kind === "sector_doc" ? previewDoc.payload.data.docTitle : "سند رسمي"} — ${previewDoc.refNo}`}
          footer={
            <>
              <Btn onClick={() => setPreviewDoc(null)}>إغلاق</Btn>
              <Btn variant="primary" onClick={() => printModal(false)}>
                <Printer size={14} /> طباعة / حفظ PDF
              </Btn>
            </>
          }
        >
          <ArchivedDocPreviewBody doc={previewDoc} />
        </Modal>
      )}

      {contractsOpen && (
        <Modal
          onClose={() => setContractsOpen(false)}
          size="xl"
          title="استوديو العقود والشهادات التخصصية"
          footer={<Btn onClick={() => setContractsOpen(false)}>إغلاق</Btn>}
        >
          <ContractsStudio sectorFilter={sector} compact />
        </Modal>
      )}
    </div>
  );
}
