import type { ArchiveSectorKey, SectorDocPrintPayload } from "./print-archive";

export interface ContractFieldDef {
  key: string;
  label: string;
  placeholder: string;
  defaultValue?: string;
}

export interface ContractTemplateDef {
  id: string;
  sector: ArchiveSectorKey;
  sectorLabel: string;
  title: string;
  subtitle: string;
  category: "عقد رسمي" | "شهادة ضمان" | "بطاقة استلام" | "إقرار وموافقة" | "محضر تصفية";
  partyRightLabel: string;
  partyLeftLabel: string;
  fields: ContractFieldDef[];
  clauses: string[];
  totalLabel?: string;
  signatureRight: string;
  signatureLeft: string;
  isCustom?: boolean;
}

export const CONTRACT_SECTOR_LABELS: Record<ArchiveSectorKey, string> = {
  retail: "التجزئة والغذائيات",
  stations: "المحطات والطاقة والمياه",
  auto: "السيارات والنقل والورش",
  fashion: "الأزياء والخياطة والذهب",
  tech: "الجوالات والإلكترونيات والشبكات",
  furniture: "الأثاث والأجهزة المنزلية",
  agri: "الزراعة والمواشي والدلالة",
  services: "العقارات والتعليم والخدمات",
  construction: "المقاولات ومواد البناء",
  health: "العيادات والمختبرات والصحة",
};

export const BUILTIN_CONTRACT_TEMPLATES: ContractTemplateDef[] = [
  // ─── AUTO ───
  {
    id: "auto_sale_contract",
    sector: "auto",
    sectorLabel: CONTRACT_SECTOR_LABELS.auto,
    title: "عقد مبايعة وبيع مركبة رسمي",
    subtitle: "نقل ملكية — معرض السيارات والأقساط",
    category: "عقد رسمي",
    partyRightLabel: "الطرف الأول (البائع / المعرض)",
    partyLeftLabel: "الطرف الثاني (المشتري)",
    fields: [
      { key: "model", label: "النوع والموديل وسنة الصنع", placeholder: "مثال: تويوتا كامري 2022" },
      { key: "chassis", label: "رقم الشاصي (VIN)", placeholder: "JTNB11HK..." },
      { key: "plate", label: "رقم اللوحة واللون", placeholder: "صنعاء / 1-12345 — أبيض" },
      { key: "mileage", label: "قراءة العداد (كم)", placeholder: "45,000 كم" },
      { key: "downpayment", label: "الدفعة الأولى المدفوعة", placeholder: "مثال: 5,000 USD" },
      { key: "installments", label: "جدول الأقساط المتبقي", placeholder: "مثال: 12 قسطاً شهرياً" },
    ],
    clauses: [
      "أقرّ الطرف الأول بخلو المركبة من أي رهون أو مخالفات أو مطالبات قانونية سابقة حتى تاريخ توقيع هذا العقد.",
      "عاين الطرف الثاني المركبة المعاينة التامة النافية للجهالة وتسلّمها بحالتها الفنية الراهنة.",
      "تبقى ملكية المركبة (أو وثيقتها الأصلية) مرهونة لضمان سداد كامل الأقساط إن كان البيع بالأقساط.",
      "يتحمل الطرف الثاني كامل المسؤولية القانونية والمرورية عن المركبة منذ لحظة استلامها.",
    ],
    totalLabel: "إجمالي قيمة البيع المتفق عليها",
    signatureRight: "توقيع وبصمة البائع / المعرض",
    signatureLeft: "توقيع وبصمة المشتري",
  },
  {
    id: "auto_rental_contract",
    sector: "auto",
    sectorLabel: CONTRACT_SECTOR_LABELS.auto,
    title: "عقد تأجير مركبة",
    subtitle: "مكاتب تأجير السيارات",
    category: "عقد رسمي",
    partyRightLabel: "المؤجر (مكتب التأجير)",
    partyLeftLabel: "المستأجر",
    fields: [
      { key: "vehicle", label: "المركبة / اللوحة", placeholder: "هيونداي سوناتا / ..." },
      { key: "period", label: "فترة الإيجار (من ← إلى)", placeholder: "من 2026-12-27 إلى 2027-01-03" },
      { key: "mileageOut", label: "العداد عند التسليم / الحد اليومي", placeholder: "32,000 كم / 250 كم يومياً" },
      { key: "deposit", label: "مبلغ التأمين المسترد", placeholder: "مبلغ نقدي / سند ضمان" },
    ],
    clauses: [
      "يلتزم المستأجر بإعادة المركبة في الموعد المحدد وبنفس الحالة الفنية ومستوى الوقود عند الاستلام.",
      "يُحظر قيادة المركبة من قِبل أي شخص غير مصرح له في هذا العقد أو استخدامها خارج النطاق المسموح.",
      "يتحمل المستأجر قيمة المخالفات المرورية وأي أضرار غير مغطاة بالتأمين تقع خلال مدة الإيجار.",
    ],
    totalLabel: "إجمالي أجرة الفترة",
    signatureRight: "توقيع مكتب التأجير",
    signatureLeft: "توقيع المستأجر",
  },
  {
    id: "auto_workshop_card",
    sector: "auto",
    sectorLabel: CONTRACT_SECTOR_LABELS.auto,
    title: "كرت فحص واستلام مركبة للصيانة",
    subtitle: "ورش الميكانيك والكهرباء والسمكرة",
    category: "بطاقة استلام",
    partyRightLabel: "الورشة / الفني المسؤول",
    partyLeftLabel: "مالك المركبة",
    fields: [
      { key: "vehicle", label: "المركبة واللوحة", placeholder: "مثال: هايلكس 2019" },
      { key: "complaint", label: "الأعطال المبلّغ عنها", placeholder: "صوت في المكابح، فحص كمبيوتر" },
      { key: "condition", label: "حالة الهيكل والمتعلقات", placeholder: "لا توجد خدوش ظاهرة / خزان نصف" },
      { key: "due", label: "الموعد التقديري للتسليم", placeholder: "خلال 48 ساعة" },
    ],
    clauses: [
      "يتم اعتماد أي قطع غيار إضافية تتجاوز التكلفة التقديرية بعد موافقة العميل هاتفياً أو كتابياً.",
      "الورشة غير مسؤولة عن أي مقتنيات ثمينة تُترك داخل المركبة لم يُصرَّح بها عند الاستلام.",
      "يضمن المركز أجور اليد لمدة 15 يوماً من تاريخ التسليم للعمل المنفّذ فقط.",
    ],
    totalLabel: "التكلفة التقديرية الأولية",
    signatureRight: "توقيع مهندس الاستقبال",
    signatureLeft: "توقيع العميل",
  },
  {
    id: "auto_waybill",
    sector: "auto",
    sectorLabel: CONTRACT_SECTOR_LABELS.auto,
    title: "بوليصة شحن ونقل بضائع",
    subtitle: "مكاتب النقل والترحيل البري",
    category: "محضر تصفية",
    partyRightLabel: "الناقل / السائق",
    partyLeftLabel: "المرسل / المرسل إليه",
    fields: [
      { key: "route", label: "خط السير (من ← إلى)", placeholder: "صنعاء ← عدن" },
      { key: "cargo", label: "وصف الحمولة والوزن", placeholder: "200 كرتون / 4 طن" },
      { key: "driver", label: "اسم السائق ورقم اللوحة", placeholder: "محمد ... / شاحنة ..." },
      { key: "receiver", label: "المرسل إليه ورقم التواصل", placeholder: "شركة ... / 777..." },
    ],
    clauses: [
      "أقرّ السائق باستلام الحمولة سليمة ومغلقة حسب العدد الموضح أعلاه ويلتزم بتسليمها كما استلمها.",
      "لا تتحمل مؤسسة النقل مسؤولية القوة القاهرة أو التلف الناتج عن سوء التغليف من المرسل.",
      "تُسدَّد أجرة النقل عند التسليم الموثّق بتوقيع المرسل إليه.",
    ],
    totalLabel: "إجمالي أجرة الشحن",
    signatureRight: "توقيع السائق / الناقل",
    signatureLeft: "توقيع المستلم النهائي",
  },

  // ─── FURNITURE ───
  {
    id: "furniture_custom_order",
    sector: "furniture",
    sectorLabel: CONTRACT_SECTOR_LABELS.furniture,
    title: "عقد تفصيل وتنفيذ أثاث بالأبعاد",
    subtitle: "ورش النجارة والمفروشات والمطابخ",
    category: "عقد رسمي",
    partyRightLabel: "المعرض / الورشة المنفّذة",
    partyLeftLabel: "العميل طالب التفصيل",
    fields: [
      { key: "itemDesc", label: "الموديل والتصميم والخامة", placeholder: "مطبخ ألمنيوم / غرفة نوم خشب زان" },
      { key: "dims", label: "الأبعاد (الطول × العرض × الارتفاع)", placeholder: "420×240×60 سم" },
      { key: "color", label: "اللون والتشطيب والاكسسوارات", placeholder: "رمادي مطفي + مفصلات هيدروليك" },
      { key: "deposit", label: "العربون وموعد التسليم", placeholder: "50% عربون — التسليم خلال 21 يوماً" },
    ],
    clauses: [
      "يُعد اعتماد العميل للأبعاد والخامة واللون نهائياً بعد توقيع هذا العقد وبدء مرحلة القص والتصنيع.",
      "يدفع العميل 50% عربوناً عند التعاقد والرصيد المتبقي كاملاً قبل التركيب النهائي في الموقع.",
      "يشمل الضمان عيوب التصنيع والمفصلات لمدة سنة واحدة ولا يشمل سوء الاستخدام أو الرطوبة الشديدة.",
    ],
    totalLabel: "إجمالي قيمة الطلبية",
    signatureRight: "توقيع الورشة / المعرض",
    signatureLeft: "توقيع العميل",
  },
  {
    id: "furniture_appliance_warranty",
    sector: "furniture",
    sectorLabel: CONTRACT_SECTOR_LABELS.furniture,
    title: "شهادة ضمان وتركيب جهاز كهربائي",
    subtitle: "الأجهزة المنزلية والتكييف",
    category: "شهادة ضمان",
    partyRightLabel: "المعرض / الوكيل",
    partyLeftLabel: "المشتري",
    fields: [
      { key: "device", label: "نوع الجهاز والموديل", placeholder: "مكيف سبليت 18000 BTU" },
      { key: "serial", label: "الرقم التسلسلي (SN)", placeholder: "SN-2026-..." },
      { key: "warranty", label: "مدة الضمان وتاريخ الانتهاء", placeholder: "24 شهراً (حتى 2028-12-27)" },
      { key: "address", label: "عنوان التوصيل والتركيب", placeholder: "الحي / الشارع / الهاتف" },
    ],
    clauses: [
      "يسري الضمان على عيوب التصنيع فقط وبشرط إبراز هذه الشهادة وسلامة الرقم التسلسلي على الجهاز.",
      "يُلغى الضمان في حال تعرض الجهاز لتذبذب كهربائي شديد أو صيانة غير مصرح بها خارج المركز.",
      "تم اختبار الجهاز وتشغيله أمام العميل واستلمه بحالة ممتازة.",
    ],
    totalLabel: "قيمة الجهاز والتركيب",
    signatureRight: "توقيع فني التركيب / المعرض",
    signatureLeft: "توقيع العميل بالاستلام",
  },

  // ─── TECH ───
  {
    id: "tech_repair_ticket",
    sector: "tech",
    sectorLabel: CONTRACT_SECTOR_LABELS.tech,
    title: "كرت استلام وصيانة جهاز إلكتروني",
    subtitle: "الجوالات والكمبيوتر والإلكترونيات",
    category: "بطاقة استلام",
    partyRightLabel: "مركز الصيانة",
    partyLeftLabel: "العميل",
    fields: [
      { key: "model", label: "الماركة والموديل واللون", placeholder: "iPhone 15 Pro / تيتانيوم" },
      { key: "imei", label: "الرقم التسلسلي / IMEI", placeholder: "354892..." },
      { key: "fault", label: "وصف العطل والملحقات المستلمة", placeholder: "تغيير شاشة — بدون شريحة" },
      { key: "estimate", label: "التكلفة والموعد التقديري", placeholder: "جاهز خلال 24 ساعة" },
    ],
    clauses: [
      "المركز غير مسؤول عن فقدان البيانات المخزنة؛ ويُنصح العميل بأخذ نسخة احتياطية قبل الصيانة.",
      "لا يحق للعميل المطالبة بالجهاز بعد مضي 30 يوماً من تاريخ إبلاغه بجاهزية الصيانة دون استلامه.",
      "تقتصر مسؤولية الضمان على القطعة المستبدلة فقط ولا تشمل الكسر أو دخول السوائل بعد التسليم.",
    ],
    totalLabel: "التكلفة التقديرية للصيانة",
    signatureRight: "توقيع فني الصيانة",
    signatureLeft: "توقيع العميل",
  },
  {
    id: "tech_device_warranty",
    sector: "tech",
    sectorLabel: CONTRACT_SECTOR_LABELS.tech,
    title: "شهادة ضمان جهاز جديد / مستعمل",
    subtitle: "توثيق IMEI وفترة الفحص والضمان",
    category: "شهادة ضمان",
    partyRightLabel: "المتجر البائع",
    partyLeftLabel: "المشتري",
    fields: [
      { key: "device", label: "اسم الجهاز والمواصفات", placeholder: "لابتوب Dell Latitude / 16GB" },
      { key: "imei", label: "IMEI / Serial Number", placeholder: "SN-..." },
      { key: "condition", label: "الحالة والبطارية والملحقات", placeholder: "مستعمل نظيف / شاحن أصلي" },
      { key: "warranty", label: "مدة الضمان", placeholder: "3 أشهر فحص وضمان تشغيل" },
    ],
    clauses: [
      "يشمل الضمان العيوب المصنعية وتشغيل اللوحة الأم فقط ولا يشمل الكسر، السوائل، أو سوء الشحن.",
      "يشترط لقبول المراجعة إحضار هذه الشهادة ومطابقة الرقم التسلسلي للجهاز.",
    ],
    totalLabel: "سعر البيع المعتمد",
    signatureRight: "توقيع المتجر وختمه",
    signatureLeft: "توقيع المشتري",
  },
  {
    id: "tech_isp_contract",
    sector: "tech",
    sectorLabel: CONTRACT_SECTOR_LABELS.tech,
    title: "عقد اشتراك وخدمة إنترنت / شبكة",
    subtitle: "مزودو الشبكات والاتصالات",
    category: "عقد رسمي",
    partyRightLabel: "مزود الخدمة / الشبكة",
    partyLeftLabel: "المشترك",
    fields: [
      { key: "plan", label: "اسم الباقة والسرعة", placeholder: "باقة منزلية 20Mbps غير محدود" },
      { key: "cpe", label: "جهاز الاستقبال / السيريال", placeholder: "راوتر / نانو ستيشن SN-..." },
      { key: "cycle", label: "تاريخ البدء والتجديد", placeholder: "يُجدد في اليوم 1 من كل شهر" },
      { key: "installFee", label: "رسوم التأسيس / عهدة الجهاز", placeholder: "جهاز مسترد عند الإلغاء" },
    ],
    clauses: [
      "تبقى أجهزة الاستقبال (إن كانت بنظام العهدة) ملكاً لمزود الخدمة وتُعاد سليمة عند إنهاء الاشتراك.",
      "يُلزم المشترك بسداد قيمة الباقة في موعد التجديد لتفادي انقطاع الخدمة تلقائياً.",
    ],
    totalLabel: "قيمة الاشتراك الشهري",
    signatureRight: "توقيع مزود الخدمة",
    signatureLeft: "توقيع المشترك",
  },

  // ─── FASHION & GOLD ───
  {
    id: "fashion_tailoring_contract",
    sector: "fashion",
    sectorLabel: CONTRACT_SECTOR_LABELS.fashion,
    title: "عقد تفصيل وأمر خياطة",
    subtitle: "مشاغل الخياطة والثياب والعبايات",
    category: "عقد رسمي",
    partyRightLabel: "المشغل / الخياط",
    partyLeftLabel: "العميل",
    fields: [
      { key: "garment", label: "نوع التفصيل والقماش واللون", placeholder: "ثوب رجالي / قماش ياباني أبيض" },
      { key: "measures", label: "القياسات المعتمدة", placeholder: "طول 58 · كتف 18 · كم 24 · رقبة 16" },
      { key: "fitting", label: "موعد البروفة والتسليم", placeholder: "البروفة: السبت — التسليم: الثلاثاء" },
      { key: "deposit", label: "العربون المدفوع", placeholder: "50% عربون" },
    ],
    clauses: [
      "يُعد توقيع العميل موافقة نهائية على القياسات ونوع القماش والتصميم المدوّن في هذا الأمر.",
      "يلتزم المشغل بالتعديل المجاني خلال 7 أيام من التسليم في حال وجود اختلاف عن القياس المدوّن.",
    ],
    totalLabel: "إجمالي قيمة التفصيل",
    signatureRight: "توقيع المشغل",
    signatureLeft: "توقيع العميل",
  },
  {
    id: "fashion_gold_receipt",
    sector: "fashion",
    sectorLabel: CONTRACT_SECTOR_LABELS.fashion,
    title: "إيصال بيع / شراء ذهب ومجوهرات رسمي",
    subtitle: "توثيق العيار والوزن والمصنعية",
    category: "عقد رسمي",
    partyRightLabel: "محل الذهب والمجوهرات",
    partyLeftLabel: "العميل",
    fields: [
      { key: "karat", label: "الوصف والعيار", placeholder: "سوار عيار 21" },
      { key: "weight", label: "الوزن الصافي (جرام)", placeholder: "14.50 جم" },
      { key: "gramRate", label: "سعر الجرام الخام", placeholder: "..." },
      { key: "making", label: "المصنعية (لكل جرام / إجمالي)", placeholder: "..." },
    ],
    clauses: [
      "يضمن المحل مطابقة العيار المذكور أعلاه للفحص الرسمي والوزن الصافي المسجل بالميزان المعتمد.",
      "عند الاسترجاع أو الاستبدال يُحتسب سعر الذهب الخام وفق تسعيرة اليوم دون قيمة المصنعية.",
    ],
    totalLabel: "الإجمالي النهائي",
    signatureRight: "توقيع وختم المحل",
    signatureLeft: "توقيع العميل",
  },

  // ─── SERVICES / REAL ESTATE / EDUCATION ───
  {
    id: "services_lease_contract",
    sector: "services",
    sectorLabel: CONTRACT_SECTOR_LABELS.services,
    title: "عقد إيجار عقاري رسمي",
    subtitle: "إدارة الأملاك والشقق والمحلات",
    category: "عقد رسمي",
    partyRightLabel: "الطرف الأول (المؤجر / المكتب)",
    partyLeftLabel: "الطرف الثاني (المستأجر)",
    fields: [
      { key: "unit", label: "وصف العقار / رقم الوحدة", placeholder: "شقة رقم 4 — الدور الثاني" },
      { key: "period", label: "مدة العقد (من ← إلى)", placeholder: "سنة ميلادية كاملة" },
      { key: "deposit", label: "مبلغ التأمين المسترد", placeholder: "يعادل إيجار شهر واحد" },
      { key: "utilities", label: "التزامات الكهرباء والمياه", placeholder: "على عاتق المستأجر حسب العداد" },
    ],
    clauses: [
      "يلتزم المستأجر بدفع الأجرة في بداية كل فترة إيجارية دون تأخير وبموجب سند قبض رسمي.",
      "يُمنع التأجير من الباطن أو تغيير نشاط الوحدة أو إجراء تعديلات إنشائية دون موافقة خطية.",
      "يُسترد التأمين عند الإخلاء بعد تسليم الوحدة سليمة وسداد كامل فواتير الخدمات.",
    ],
    totalLabel: "القيمة الإيجارية الدورية",
    signatureRight: "توقيع المؤجر / المكتب",
    signatureLeft: "توقيع المستأجر",
  },
  {
    id: "services_student_contract",
    sector: "services",
    sectorLabel: CONTRACT_SECTOR_LABELS.services,
    title: "عقد تسجيل طالب وتقسيط رسوم دراسية",
    subtitle: "المدارس والمعاهد الخاصة والتدريب",
    category: "عقد رسمي",
    partyRightLabel: "إدارة المدرسة / المعهد",
    partyLeftLabel: "ولي الأمر / الطالب",
    fields: [
      { key: "program", label: "الصف / البرنامج التدريبي", placeholder: "الصف السابع / دبلوم لغة إنجليزية" },
      { key: "guardian", label: "اسم ولي الأمر والهاتف", placeholder: "..." },
      { key: "plan", label: "نظام السداد والأقساط", placeholder: "3 أقساط موزعة على الفصل" },
      { key: "paidNow", label: "المدفوع عند التسجيل", placeholder: "..." },
    ],
    clauses: [
      "يلتزم ولي الأمر بسداد الأقساط في مواعيد استحقاقها المقررة وفق الجدول المعتمد لدى الإدارة.",
      "تخضع سياسة الانسحاب واسترداد الرسوم للائحة الداخلية المعتمدة قبل بدء الدراسة.",
    ],
    totalLabel: "إجمالي الرسوم الدراسية",
    signatureRight: "توقيع الإدارة المالية",
    signatureLeft: "توقيع ولي الأمر",
  },
  {
    id: "services_van_custody",
    sector: "services",
    sectorLabel: CONTRACT_SECTOR_LABELS.services,
    title: "محضر تسليم وعهدة سيارة مندوب (فان)",
    subtitle: "شركات التوزيع والمبيعات الميدانية",
    category: "محضر تصفية",
    partyRightLabel: "أمين المخزن / المشرف",
    partyLeftLabel: "المندوب المستلم",
    fields: [
      { key: "van", label: "رقم السيارة وخط التوزيع", placeholder: "فان #3 — خط الجنوب" },
      { key: "stockOut", label: "قيمة البضاعة المحمّلة", placeholder: "..." },
      { key: "cashOpen", label: "العهدة النقدية للفكة", placeholder: "..." },
      { key: "returned", label: "البضاعة المرتجعة / التالفة", placeholder: "..." },
    ],
    clauses: [
      "أقرّ المندوب باستلام البضاعة والعهدة النقدية الموضحة أعلاه، ويُحاسب على أي عجز في الجرد المسائي.",
      "تُورَّد المتحصلات النقدية يومياً لصندوق الشركة مع إرفاق فواتير المبيعات النقدية والآجلة.",
    ],
    totalLabel: "صافي المبيعات المطلوب توريده",
    signatureRight: "توقيع المشرف / أمين المخزن",
    signatureLeft: "توقيع المندوب",
  },

  // ─── STATIONS / ENERGY / WATER ───
  {
    id: "stations_solar_contract",
    sector: "stations",
    sectorLabel: CONTRACT_SECTOR_LABELS.stations,
    title: "عقد توريد وتركيب منظومة طاقة شمسية",
    subtitle: "ألواح، بطاريات، إنفرتر، وهياكل تثبيت",
    category: "عقد رسمي",
    partyRightLabel: "الشركة المنفّذة",
    partyLeftLabel: "العميل المستفيد",
    fields: [
      { key: "capacity", label: "قدرة المنظومة والمكونات", placeholder: "5KW + 8 ألواح + بطاريتين ليثيوم" },
      { key: "serials", label: "الأرقام التسلسلية للإنفرتر والبطاريات", placeholder: "INV-... / BAT-..." },
      { key: "warranty", label: "مدد الضمان المعتمدة", placeholder: "الألواح 10 سنوات / الإنفرتر سنتان" },
      { key: "location", label: "موقع التركيب وموعد التسليم", placeholder: "..." },
    ],
    clauses: [
      "تلتزم الشركة بتركيب المنظومة وفق المواصفات الفنية المعتمدة وتشغيلها واختبار الأحمال أمام العميل.",
      "يسري الضمان على عيوب التصنيع فقط، ولا يشمل الحوادث الطبيعية أو العبث بالتوصيلات الكهربائية.",
    ],
    totalLabel: "إجمالي قيمة المنظومة والتركيب",
    signatureRight: "توقيع المهندس / الشركة",
    signatureLeft: "توقيع العميل",
  },
  {
    id: "stations_meter_contract",
    sector: "stations",
    sectorLabel: CONTRACT_SECTOR_LABELS.stations,
    title: "عقد اشتراك وتركيب عداد (مياه / كهرباء)",
    subtitle: "المحطات والشبكات الخاصة",
    category: "عقد رسمي",
    partyRightLabel: "إدارة المحطة / الشبكة",
    partyLeftLabel: "المشترك",
    fields: [
      { key: "meterNo", label: "رقم العداد / الخط", placeholder: "M-1042" },
      { key: "initialReading", label: "القراءة الابتدائية", placeholder: "0000.0" },
      { key: "tariff", label: "التسعيرة المعتمدة للوحدة", placeholder: "حسب الشريحة / سعر الكيلو أو المتر" },
      { key: "deposit", label: "تأمين الاشتراك / رسوم الربط", placeholder: "..." },
    ],
    clauses: [
      "يلتزم المشترك بسداد الفاتورة الشهرية خلال 7 أيام من إصدار قراءة العداد لتفادي فصل الخدمة.",
      "يُحظر العبث بالعداد أو التوصيل قبل العداد، وفي حال ذلك تُطبَّق الغرامة المقررة في لائحة المحطة.",
    ],
    totalLabel: "رسوم التأسيس والتأمين",
    signatureRight: "توقيع إدارة المحطة",
    signatureLeft: "توقيع المشترك",
  },

  // ─── AGRI ───
  {
    id: "agri_auction_agreement",
    sector: "agri",
    sectorLabel: CONTRACT_SECTOR_LABELS.agri,
    title: "اتفاقية دلالة وتصفية محصول / مواشي",
    subtitle: "أسواق الخضار والفواكه والحراج",
    category: "محضر تصفية",
    partyRightLabel: "المكتب / الدلّال",
    partyLeftLabel: "المزارع / المالك",
    fields: [
      { key: "product", label: "نوع المحصول / المواشي والكمية", placeholder: "150 صندوق طماطم" },
      { key: "commission", label: "نسبة عمولة الدلالة", placeholder: "5% من إجمالي البيع" },
      { key: "deductions", label: "مصاريف النقل والتحميل والسوق", placeholder: "..." },
      { key: "crates", label: "عهدة الصناديق المسلّمة / المسترجعة", placeholder: "..." },
    ],
    clauses: [
      "يُصفّى صافي مستحق المزارع بعد خصم عمولة الدلالة والنقل والرسوم الموضحة أعلاه.",
      "يُوثّق أي سحب نقدي سابق (سلفة موسمية) أو عهدة صناديق ضمن نفس كشف التصفية.",
    ],
    totalLabel: "صافي المستحق للمزارع",
    signatureRight: "توقيع الدلّال / المحاسب",
    signatureLeft: "توقيع المزارع / المالك",
  },
  {
    id: "agri_seasonal_debt",
    sector: "agri",
    sectorLabel: CONTRACT_SECTOR_LABELS.agri,
    title: "سند جدولة دين موسمي لمزارع",
    subtitle: "توريد البذور والأسمدة والمبيدات بالآجل",
    category: "إقرار وموافقة",
    partyRightLabel: "الجهة المورّدة",
    partyLeftLabel: "المزارع المدين",
    fields: [
      { key: "season", label: "اسم الموسم الزراعي", placeholder: "موسم صيف 2027" },
      { key: "dueDate", label: "تاريخ الاستحقاق (عند الحصاد)", placeholder: "2027-06-30" },
      { key: "inputs", label: "أبرز المستلزمات المسلّمة", placeholder: "بذور، أسمدة، مبيدات" },
      { key: "guarantor", label: "الضامن / المرجع (اختياري)", placeholder: "..." },
    ],
    clauses: [
      "أقرّ المزارع باستلام كامل المستلزمات الزراعية المذكورة أعلاه وسلامتها ومطابقتها للمطلوب.",
      "يتعهد بسداد كامل المبلغ المستحق في موعد الحصاد المتفق عليه أو من حصيلة البيع عبر الدلالة.",
    ],
    totalLabel: "إجمالي الدين الموسمي المعتمد",
    signatureRight: "توقيع المورّد",
    signatureLeft: "توقيع وبصمة المزارع",
  },

  // ─── RETAIL ───
  {
    id: "retail_wholesale_supply",
    sector: "retail",
    sectorLabel: CONTRACT_SECTOR_LABELS.retail,
    title: "عقد توريد دوري / آجل لمواد غذائية",
    subtitle: "الموردون وتجار الجملة والبقالات",
    category: "عقد رسمي",
    partyRightLabel: "المورد / الموزّع",
    partyLeftLabel: "العميل / المتجر",
    fields: [
      { key: "creditLimit", label: "سقف المديونية المسموح", placeholder: "مثال: 500,000" },
      { key: "cycle", label: "دورة السداد (أسبوعي / شهري)", placeholder: "كل 15 يوماً" },
      { key: "expiryPolicy", label: "سياسة المرتجع وقريب الانتهاء", placeholder: "الإبلاغ قبل 60 يوماً من الانتهاء" },
      { key: "delivery", label: "مواعيد التوريد والتوصيل", placeholder: "السبت والثلاثاء" },
    ],
    clauses: [
      "لا يتجاوز رصيد الحساب الآجل السقف الائتماني المحدد إلا بموافقة خطية من الإدارة.",
      "تُستبدل الأصناف القريبة من الانتهاء وفق السياسة المتفق عليها وبشرط سلامة العبوة الأصلية.",
    ],
    totalLabel: "السقف الائتماني المعتمد",
    signatureRight: "توقيع المورد",
    signatureLeft: "توقيع العميل / المتجر",
  },

  // ─── CONSTRUCTION ───
  {
    id: "construction_batch_contract",
    sector: "construction",
    sectorLabel: CONTRACT_SECTOR_LABELS.construction,
    title: "عقد توريد مواد بناء على دفعات جزئية",
    subtitle: "الإسمنت، الحديد، الكري، والبلوك",
    category: "عقد رسمي",
    partyRightLabel: "المؤسسة المورّدة",
    partyLeftLabel: "العميل / المقاول",
    fields: [
      { key: "material", label: "المادة والمواصفات", placeholder: "إسمنت بورتلاندي — 500 كيس" },
      { key: "site", label: "عنوان الموقع / المشروع", placeholder: "..." },
      { key: "schedule", label: "آلية السحب والتسليم", placeholder: "عند الطلب بسندات تسليم جزئي" },
      { key: "validity", label: "صلاحية حجز السعر", placeholder: "لمدة 60 يوماً من التعاقد" },
    ],
    clauses: [
      "تُسحب الكمية المحجوزة على دفعات موثّقة بسند تسليم جزئي يوقّعه السائق والمستلم في الموقع.",
      "السعر المثبت في هذا العقد يسري على كامل الكمية المدفوعة مقدماً طوال مدة الصلاحية.",
    ],
    totalLabel: "إجمالي قيمة العقد",
    signatureRight: "توقيع المؤسسة المورّدة",
    signatureLeft: "توقيع العميل / المقاول",
  },

  // ─── HEALTH ───
  {
    id: "health_informed_consent",
    sector: "health",
    sectorLabel: CONTRACT_SECTOR_LABELS.health,
    title: "نموذج موافقة مستنيرة على إجراء طبي",
    subtitle: "العيادات، الأسنان، الجلدية والتجميل",
    category: "إقرار وموافقة",
    partyRightLabel: "المركز / الطبيب المعالج",
    partyLeftLabel: "المريض / ولي الأمر",
    fields: [
      { key: "procedure", label: "نوع الإجراء / الجلسات", placeholder: "زراعة سن / جلسة ليزر / عملية صغرى" },
      { key: "doctor", label: "الطبيب المسؤول", placeholder: "د. ..." },
      { key: "allergies", label: "الأمراض المزمنة أو التحسس", placeholder: "لا يوجد / ..." },
      { key: "sessions", label: "عدد الجلسات المتوقعة", placeholder: "3 جلسات" },
    ],
    clauses: [
      "أقرّ المريض بأن الطبيب المعالج قد شرح له طبيعة الإجراء وفوائده والبدائل المتاحة والمضاعفات المحتملة.",
      "أفصح المريض عن كامل تاريخه المرضي والأدوية التي يتناولها وحالات التحسس إن وجدت.",
      "يوافق المريض على تلقي الإجراء الطبي المذكور أعلاه بمحض إرادته الكاملة.",
    ],
    totalLabel: "التكلفة المعتمدة للإجراء",
    signatureRight: "توقيع الطبيب المعالج",
    signatureLeft: "توقيع المريض / ولي الأمر",
  },
  {
    id: "health_sick_leave",
    sector: "health",
    sectorLabel: CONTRACT_SECTOR_LABELS.health,
    title: "تقرير وشهادة إجازة مرضية",
    subtitle: "إثبات مراجعة وراحة طبية رسمية",
    category: "شهادة ضمان",
    partyRightLabel: "المركز الطبي / الطبيب",
    partyLeftLabel: "اسم المراجع / المريض",
    fields: [
      { key: "diagnosis", label: "الشكوى / التشخيص المختصر", placeholder: "نزلة برد حادة وإرهاق" },
      { key: "days", label: "مدة الراحة الطبية", placeholder: "يومان (2 يوم)" },
      { key: "dates", label: "الفترة (من ← إلى)", placeholder: "من 2026-12-27 إلى 2026-12-28" },
      { key: "employer", label: "الجهة الموجه إليها التقرير", placeholder: "لمن يهمه الأمر" },
    ],
    clauses: [
      "راجَع المريض المذكور أعلاه العيادة وخضع للفحص الطبي وتقرر منحه راحة طبية للمدة المحددة.",
      "تُعد هذه الشهادة صالحة ومعتمدة عند اقترانها بتوقيع الطبيب المعالج وختم المركز الطبي.",
    ],
    signatureRight: "توقيع وختم الطبيب المعالج",
    signatureLeft: "ختم المركز الطبي",
  },
];

// =============================================================================
// Custom User Contract Templates (per company in localStorage)
// =============================================================================
function customTplStorageKey(companyId: string): string {
  return `mizan-custom-contract-tpls:${companyId || "default"}`;
}

export function loadCustomContractTemplates(companyId: string): ContractTemplateDef[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(customTplStorageKey(companyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ContractTemplateDef[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomContractTemplates(companyId: string, list: ContractTemplateDef[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(customTplStorageKey(companyId), JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function getAllContractTemplates(companyId?: string): ContractTemplateDef[] {
  const custom = companyId ? loadCustomContractTemplates(companyId) : [];
  return [...custom, ...BUILTIN_CONTRACT_TEMPLATES];
}

export function getContractTemplatesForSector(
  sector: ArchiveSectorKey,
  companyId?: string,
): ContractTemplateDef[] {
  return getAllContractTemplates(companyId).filter((t) => t.sector === sector);
}

export function buildContractArchivePayload(
  tpl: ContractTemplateDef,
  values: Record<string, string>,
  opts: {
    totalFormatted?: string;
    notes?: string;
    extraClauses?: string[];
  } = {},
): SectorDocPrintPayload {
  const fields = tpl.fields.map((f) => ({
    label: f.label,
    value: (values[f.key] ?? "").trim() || f.defaultValue || "—",
  }));
  const clauses = [...tpl.clauses, ...(opts.extraClauses ?? []).map((c) => c.trim()).filter(Boolean)];
  return {
    sector: tpl.sector,
    docTitle: tpl.title,
    subtitle: tpl.subtitle,
    fields,
    clauses,
    totalLabel: opts.totalFormatted ? tpl.totalLabel || "الإجمالي المعتمد" : undefined,
    totalValue: opts.totalFormatted || undefined,
    notes: opts.notes?.trim() || undefined,
    partyRightLabel: tpl.partyRightLabel,
    partyLeftLabel: tpl.partyLeftLabel,
    signatureRight: tpl.signatureRight,
    signatureLeft: tpl.signatureLeft,
  };
}

export function formatContractWhatsAppText(input: {
  companyName: string;
  refNo: string;
  date: string;
  subjectName: string;
  payload: SectorDocPrintPayload;
}): string {
  const lines: string[] = [
    `*${input.companyName}*`,
    `📄 *${input.payload.docTitle}*`,
    `رقم المستند: ${input.refNo} | التاريخ: ${input.date}`,
    `الطرف: ${input.subjectName}`,
    "──────────────",
  ];
  for (const f of input.payload.fields) {
    lines.push(`• ${f.label}: ${f.value}`);
  }
  if (input.payload.totalValue) {
    lines.push(`──────────────`);
    lines.push(`*${input.payload.totalLabel || "الإجمالي"}: ${input.payload.totalValue}*`);
  }
  if (input.payload.clauses && input.payload.clauses.length > 0) {
    lines.push(`──────────────`);
    lines.push(`*أبرز الشروط والبنود:*`);
    input.payload.clauses.slice(0, 3).forEach((c, i) => {
      lines.push(`${i + 1}. ${c}`);
    });
  }
  if (input.payload.notes) {
    lines.push(`ملاحظات: ${input.payload.notes}`);
  }
  return lines.join("\n");
}
