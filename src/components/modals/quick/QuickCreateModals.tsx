"use client";

import { useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Contacts } from "@capacitor-community/contacts";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Contact, Edit3, PackagePlus, Plus, Trash2, UserPlus } from "lucide-react";
import { useApp } from "../../AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, inputCls } from "../../ui/ui";
import type { AccType } from "@/lib/demo-data";
import { CURRENCIES, CUR_CODES, localISODate, round2, type CurCode } from "@/lib/format";
import { loadCategoryCatalog, loadUnitCatalog, saveItemMeta, type AltUnit } from "@/lib/items-pos-store";
import { buildQuickPartyOpeningEntry, nextSequentialCode, savePartyExtra, savePendingPreAction } from "@/lib/quick-forms-store";
import { QuickUnitModal } from "@/components/inventory/QuickUnitModal";
import { getSectionUiConfig } from "@/lib/section-ui-config";

type AccKind = "customer" | "supplier" | "employee" | "expense" | "other";

const KIND_LABELS: Record<AccKind, string> = {
  customer: "عميل",
  supplier: "مورد",
  employee: "موظف",
  expense: "مصروف",
  other: "أخرى",
};

const OTHER_ACC_TYPES: { value: AccType; label: string }[] = [
  { value: "asset", label: "أصول" },
  { value: "liability", label: "خصوم" },
  { value: "equity", label: "حقوق ملكية" },
  { value: "revenue", label: "إيرادات" },
  { value: "expense", label: "مصروفات" },
];

/** فورم إضافة حساب جديد موحّد (عميل / مورد / موظف / مصروف / أخرى) */
export function QuickAccountModal({
  defaultKind = "customer",
  onCreated,
}: {
  defaultKind?: AccKind;
  onCreated?: (partyId: string) => void;
}) {
  const router = useRouter();
  const {
    activeCompanyId, company, accounts, employees, rates,
    addParty, addEmployee, addAccount, submitEntry, closeModal, toast,
  } = useApp();

  const [kind, setKind] = useState<AccKind>(defaultKind);
  const [otherType, setOtherType] = useState<AccType>("asset");
  const otherParentGroups = useMemo(
    () =>
      accounts
        .filter((a) => !a.leaf && a.type === otherType)
        .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })),
    [accounts, otherType],
  );
  const [otherParent, setOtherParent] = useState("");
  const effectiveOtherParent = otherParentGroups.some((g) => g.code === otherParent)
    ? otherParent
    : (otherParentGroups[0]?.code ?? "1");

  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("967");
  const [phone, setPhone] = useState("");
  const [groupName, setGroupName] = useState("");
  const [creditLimit, setCreditLimit] = useState("0");
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingCur, setOpeningCur] = useState<CurCode>(company.baseCurrency);
  const [openingDir, setOpeningDir] = useState<"dr" | "cr">(defaultKind === "supplier" ? "cr" : "dr");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const handleKindChange = (nextKind: AccKind) => {
    setKind(nextKind);
    setOpeningDir(nextKind === "supplier" ? "cr" : "dr");
  };

  const importContact = async () => {
    if (!Capacitor.isNativePlatform()) {
      toast("info", "استيراد جهات الاتصال متاح في تطبيق الهاتف المثبت", "يمكنك كتابة الاسم والرقم مباشرة في نسخة الويب.");
      return;
    }
    try {
      const { contact } = await Contacts.pickContact({
        projection: { name: true, phones: true },
      });
      const displayName = contact.name?.display?.trim()
        || [contact.name?.given, contact.name?.middle, contact.name?.family].filter(Boolean).join(" ").trim();
      const phoneNumber = contact.phones?.find((entry) => entry.number?.trim())?.number?.trim();
      if (displayName) setName(displayName);
      if (phoneNumber) setPhone(phoneNumber);
      if (displayName || phoneNumber) toast("success", "تم استيراد جهة الاتصال");
      else toast("info", "جهة الاتصال لا تحتوي على اسم أو رقم هاتف.");
    } catch {
      toast("warn", "تم إلغاء اختيار جهة الاتصال أو تعذر الوصول إليها");
    }
  };

  const handleSave = (openStatement: boolean) => {
    const cleanName = name.trim();
    if (!cleanName) { setErrors(["اسم الحساب مطلوب."]); return; }
    const limitNum = Math.max(0, Number(creditLimit) || 0);
    const openAmt = round2(Math.max(0, Number(openingAmount) || 0));
    const rate = openingCur === company.baseCurrency ? 1 : rates[openingCur];
    const city = address.trim() || "غير محدد";
    const fullPhone = phone.trim();

    if (kind === "customer" || kind === "supplier") {
      const res = addParty({
        name: cleanName,
        kind,
        city,
        phone: fullPhone,
        cur: openingCur,
        ...(kind === "customer" ? { limit: limitNum } : {}),
      });
      if (!res.ok || !res.id) { setErrors([res.error ?? "تعذر إضافة الحساب."]); return; }

      savePartyExtra(activeCompanyId, res.id, { groupName: groupName.trim(), address: address.trim(), notes: notes.trim(), countryCode, accountType: kind });

      let openingPosted = false;
      let openingError: string | undefined;
      if (openAmt > 0) {
        const entryRes = submitEntry(
          buildQuickPartyOpeningEntry({
            partyId: res.id,
            partyName: cleanName,
            kind,
            amount: openAmt,
            dir: openingDir,
            cur: openingCur,
            rate,
            date: localISODate(),
          }),
          "post",
        );
        if (entryRes.ok) openingPosted = true;
        else openingError = entryRes.errors[0] ?? "تعذر ترحيل القيد الافتتاحي.";
      }

      if (openingError) {
        toast("warn", `تم إضافة ${KIND_LABELS[kind]} بدون رصيد افتتاحي`, openingError);
      } else {
        toast("success", `تم إضافة ${KIND_LABELS[kind]} جديد`, openingPosted ? `${cleanName} مع قيد افتتاحي متوازن` : cleanName);
      }
      onCreated?.(res.id);
      closeModal();
      if (openStatement) {
        savePendingPreAction("statement-party", res.id);
        router.push("/parties");
      }
      return;
    }

    if (kind === "employee") {
      const code = nextSequentialCode(employees.map((e) => e.code), "E-", 3);
      const res = addEmployee({
        code,
        name: cleanName,
        role: groupName.trim() || "موظف",
        department: address.trim() || "عام",
        phone: fullPhone,
        baseSalary: openAmt,
        allowances: 0,
        deductions: 0,
        hireDate: localISODate(),
      });
      if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الموظف."]); return; }
      toast("success", "تم إضافة الموظف", cleanName);
      closeModal();
      if (openStatement) router.push("/payroll");
      return;
    }

    // Expense or Other → create real chart-of-accounts leaf account
    const resolvedType: AccType = kind === "expense" ? "expense" : otherType;
    const resolvedParent = kind === "expense" ? "52" : effectiveOtherParent;
    const prefix = kind === "expense" ? "52" : (resolvedParent.length >= 2 ? resolvedParent.slice(0, 2) : `${resolvedParent}2`);
    let seq = 11;
    let code = `${prefix}${seq}`;
    while (accounts.some((a) => a.code === code)) { seq += 1; code = `${prefix}${seq}`; }
    const res = addAccount({
      code,
      name: cleanName,
      type: resolvedType,
      parent: resolvedParent,
      leaf: true,
      cur: openingCur,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الحساب."]); return; }
    let accOpeningError: string | undefined;
    if (openAmt > 0) {
      const entryRes = submitEntry({
        date: localISODate(),
        type: "opening",
        openingKey: `opening:acc:${code}`,
        cur: openingCur,
        rate,
        auto: false,
        desc: `رصيد افتتاحي — ${cleanName}`,
        lines: openingDir === "dr"
          ? [{ acc: code, dr: openAmt, cr: 0, memo: cleanName }, { acc: "3101", dr: 0, cr: openAmt, memo: cleanName }]
          : [{ acc: "3101", dr: openAmt, cr: 0, memo: cleanName }, { acc: code, dr: 0, cr: openAmt, memo: cleanName }],
      }, "post");
      if (!entryRes.ok) accOpeningError = entryRes.errors[0] ?? "تعذر ترحيل القيد الافتتاحي.";
    }
    if (accOpeningError) {
      toast("warn", `تم إضافة حساب ${KIND_LABELS[kind]} بدون رصيد افتتاحي`, accOpeningError);
    } else {
      toast("success", `تم إضافة حساب ${KIND_LABELS[kind]}`, `${code} – ${cleanName}`);
    }
    closeModal();
    if (openStatement) router.push("/accounts");
  };

  return (
    <Modal title={`إضافة ${KIND_LABELS[kind]} جديد`} subtitle="نموذج موحّد مع خيار الرصيد الافتتاحي المتوازن تلقائياً" size="md" onClose={closeModal}
      footer={
        <div className="ms-auto flex flex-wrap gap-2">
          <Btn onClick={closeModal}>إلغاء</Btn>
          <Btn onClick={() => handleSave(true)}>حفظ وفتح الكشف</Btn>
          <Btn variant="primary" onClick={() => handleSave(false)}><UserPlus size={15} /> حفظ</Btn>
        </div>
      }>
      <ErrorList errors={errors} />
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="التصنيف / النوع">
            <select value={kind} onChange={(e) => handleKindChange(e.target.value as AccKind)} className={inputCls}>
              {(Object.keys(KIND_LABELS) as AccKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
            </select>
          </Field>
          <Field label="المجموعة الفرعية (اختياري)">
            <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="مثال: عملاء آجل / موردو جملة" className={inputCls} />
          </Field>
        </div>

        {kind === "other" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="طبيعة الحساب">
              <select value={otherType} onChange={(e) => setOtherType(e.target.value as AccType)} className={inputCls}>
                {OTHER_ACC_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="الحساب الرئيسي">
              <select value={effectiveOtherParent} onChange={(e) => setOtherParent(e.target.value)} className={inputCls}>
                {otherParentGroups.map((g) => <option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}
              </select>
            </Field>
          </div>
        )}

        <Field label="اسم الحساب *">
          <div className="flex gap-1.5">
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={`اسم ${KIND_LABELS[kind]}…`} className={inputCls} />
            <button type="button" onClick={() => void importContact()} title="استيراد من جهات الاتصال" aria-label="استيراد من جهات الاتصال"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-surface-2">
              <Contact size={16} />
            </button>
          </div>
        </Field>

        <div className="grid grid-cols-[95px_1fr] gap-2">
          <Field label="مفتاح الدولة">
            <input value={countryCode} onChange={(e) => setCountryCode(e.target.value)} dir="ltr" className={`${inputCls} num`} />
          </Field>
          <Field label="رقم الهاتف / واتساب">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="777123456" className={`${inputCls} num`} />
          </Field>
        </div>

        {kind === "customer" && (
          <Field label="سقف المديونية (0 = غير محدود)">
            <input type="number" min={0} value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className={`${inputCls} num`} />
          </Field>
        )}

        <div className="rounded-lg border border-warn-border bg-warn-soft p-3">
          <div className="mb-2 text-xs font-extrabold text-warn">الرصيد الافتتاحي (اختياري)</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px_auto]">
            <input type="number" min={0} step="any" value={openingAmount} onChange={(e) => setOpeningAmount(e.target.value)} placeholder="0.00" className={`${inputCls} num`} />
            <select value={openingCur} onChange={(e) => setOpeningCur(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" onClick={() => setOpeningDir("dr")} className={`h-9 rounded-md border px-3 text-xs font-bold ${openingDir === "dr" ? "border-bad-btn bg-bad-btn text-white" : "border-line bg-white"}`}>عليه</button>
              <button type="button" onClick={() => setOpeningDir("cr")} className={`h-9 rounded-md border px-3 text-xs font-bold ${openingDir === "cr" ? "border-ok-btn bg-ok-btn text-white" : "border-line bg-white"}`}>له</button>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-warn">عند إدخال مبلغ أكبر من صفر يُنشئ النظام قيداً افتتاحياً متوازناً مقابل رأس المال (3101).</p>
        </div>

        <Field label="العنوان / المدينة"><input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="مثال: صنعاء — شارع الستين" className={inputCls} /></Field>
        <Field label="ملاحظات"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-md border border-line p-2 text-sm" /></Field>
      </div>
    </Modal>
  );
}

/** فورم إضافة صنف سريع (من داخل الفاتورة أو الكاشير) */
export function QuickItemModal({ initialBarcode = "", onCreated }: {
  initialBarcode?: string;
  onCreated?: (code: string, meta?: { name: string; unit: string; cost: number; price: number }) => void;
}) {
  const { activeCompanyId, company, items, addItem, closeModal, toast, businessProfile } = useApp();
  const sectionCfg = getSectionUiConfig(businessProfile);
  const [categoryCatalog] = useState<string[]>(() =>
    loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories),
  );
  const [barcode, setBarcode] = useState(initialBarcode);
  const [name, setName] = useState("");
  const [category, setCategory] = useState(() =>
    loadCategoryCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedCategories)[0] ?? "عام",
  );
  const [unit, setUnit] = useState(() => sectionCfg.items.defaultUnit);
  const [cost, setCost] = useState("0");
  const [price, setPrice] = useState("0");
  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [altUnits, setAltUnits] = useState<AltUnit[]>([]);
  const [unitCatalog, setUnitCatalog] = useState<string[]>(() =>
    loadUnitCatalog(activeCompanyId, sectionCfg.activityId, sectionCfg.items.suggestedUnits),
  );
  const [unitModal, setUnitModal] = useState<{ initialUnit?: AltUnit; editingIndex?: number } | null>(null);
  const [showBarcode, setShowBarcode] = useState(Boolean(initialBarcode) || sectionCfg.items.showBarcode);
  const [showSpecs, setShowSpecs] = useState(sectionCfg.items.customFields.length > 0 && sectionCfg.items.defaultOpenSections.specs);
  const [showUnits, setShowUnits] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const save = () => {
    if (!name.trim()) { setErrors(["اسم الصنف مطلوب."]); return; }
    const costNum = Number(cost) || 0;
    const priceNum = Number(price) || 0;
    if (costNum < 0 || priceNum < 0) { setErrors(["الأسعار يجب أن تكون صفراً أو أكبر."]); return; }

    const code = nextSequentialCode(items.map((i) => i.code), "IT-", 4);
    const cleanName = name.trim();
    const cleanUnit = unit.trim() || sectionCfg.items.defaultUnit;

    const chosenCategory = category.trim() || categoryCatalog[0] || "عام";
    const res = addItem({
      activityId: sectionCfg.activityId,
      code,
      barcode: barcode.trim(),
      name: cleanName,
      unit: cleanUnit,
      cost: costNum,
      price: priceNum,
      stock: 0,
      reorder: 5,
      ...(altUnits.length ? { altUnits } : {}),
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر حفظ الصنف."]); return; }
    const cleanSpecs: Record<string, string> = {};
    for (const [k, v] of Object.entries(specs)) {
      if (v && v.trim()) cleanSpecs[k] = v.trim();
    }
    saveItemMeta(activeCompanyId, code, {
      activityId: sectionCfg.activityId,
      category: chosenCategory,
      ...(altUnits.length ? { altUnits } : {}),
      ...(Object.keys(cleanSpecs).length ? { specs: cleanSpecs } : {}),
    });
    toast("success", `تم إضافة ${businessProfile.labels.item}`, `${code} – ${cleanName}`);
    if (onCreated) onCreated(code, { name: cleanName, unit: cleanUnit, cost: costNum, price: priceNum });
    closeModal();
  };

  return (
    <>
      <Modal title={`إضافة ${businessProfile.labels.item} سريع`} subtitle={`مهيأ حسب قسم: ${sectionCfg.activityName}`} size="sm" onClose={closeModal}
        footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><PackagePlus size={15} /> حفظ وإضافة للفاتورة فوراً</Btn></div>}>
        <ErrorList errors={errors} />
        <div className="space-y-3">
          <Field label={`${sectionCfg.items.nameLabel} *`}>
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={sectionCfg.items.namePlaceholder} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الفئة *">
              <select
                value={categoryCatalog.includes(category) ? category : (categoryCatalog[0] ?? "عام")}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="فئة الصنف"
                className={inputCls}
              >
                {categoryCatalog.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={sectionCfg.items.unitLabel}>
              <input value={unit} onChange={(e) => setUnit(e.target.value)} list="mizan-quick-item-units" placeholder={sectionCfg.items.defaultUnit} className={inputCls} />
              <datalist id="mizan-quick-item-units">{Array.from(new Set([...sectionCfg.items.suggestedUnits, ...unitCatalog])).map((u) => <option key={u} value={u} />)}</datalist>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={sectionCfg.items.costLabel}><input type="number" min={0} step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label={sectionCfg.items.priceLabel}><input type="number" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {sectionCfg.items.customFields.length > 0 && (
              <button type="button" onClick={() => setShowSpecs((v) => !v)}
                className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-bold ${showSpecs ? "border-accent bg-accent text-accent-ink" : Object.values(specs).some((v) => v.trim()) ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-slate-50 text-navy-800"}`}>
                {showSpecs ? <ChevronUp size={13} /> : <ChevronDown size={13} />} المواصفات
              </button>
            )}
            <button type="button" onClick={() => setShowBarcode((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-bold ${showBarcode ? "border-accent bg-accent text-accent-ink" : barcode.trim() ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-slate-50 text-navy-800"}`}>
              {showBarcode ? <ChevronUp size={13} /> : <ChevronDown size={13} />} {sectionCfg.items.barcodeLabel}
            </button>
            <button type="button" onClick={() => setShowUnits((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-bold ${showUnits ? "border-accent bg-accent text-accent-ink" : altUnits.length ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-slate-50 text-navy-800"}`}>
              {showUnits ? <ChevronUp size={13} /> : <ChevronDown size={13} />} وحدات إضافية{altUnits.length ? ` (${altUnits.length})` : ""}
            </button>
          </div>
          {showSpecs && sectionCfg.items.customFields.length > 0 && (
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-blue-mid/25 bg-blue-soft/30 p-2.5 sm:grid-cols-2">
              {sectionCfg.items.customFields.slice(0, 4).map((cf) => (
                <Field key={cf.key} label={cf.label}>
                  {cf.type === "select" && cf.options ? (
                    <select
                      value={specs[cf.key] ?? ""}
                      onChange={(e) => setSpecs((prev) => ({ ...prev, [cf.key]: e.target.value }))}
                      aria-label={cf.label}
                      className={inputCls}
                    >
                      <option value="">اختر…</option>
                      {cf.options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input
                      type={cf.type === "number" ? "number" : cf.type === "date" ? "date" : "text"}
                      step={cf.type === "number" ? "any" : undefined}
                      dir={cf.dir}
                      value={specs[cf.key] ?? ""}
                      onChange={(e) => setSpecs((prev) => ({ ...prev, [cf.key]: e.target.value }))}
                      placeholder={cf.placeholder}
                      className={inputCls}
                    />
                  )}
                </Field>
              ))}
            </div>
          )}
          {showBarcode && (
            <Field label={sectionCfg.items.barcodeLabel}>
              <input value={barcode} onChange={(e) => setBarcode(e.target.value)} dir="ltr" placeholder="6281000..." className={`${inputCls} num`} />
            </Field>
          )}
          {showUnits && (
            <div className="space-y-2 rounded-lg border border-line bg-slate-50 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-navy-900">الوحدات الإضافية</span>
                <Btn size="sm" variant="primary" onClick={() => setUnitModal({})}><Plus size={13} /> إضافة وحدة</Btn>
              </div>
              {altUnits.map((u, idx) => (
                <div key={`${u.name}-${idx}`} className="flex items-center justify-between gap-2 rounded border border-line bg-white px-2.5 py-1.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-navy-900">{u.name}</span>
                    <Badge tone="blue">×{u.factor}</Badge>
                    <span className="num text-ok">{u.price}</span>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" aria-label={`تعديل وحدة ${u.name}`} onClick={() => setUnitModal({ initialUnit: u, editingIndex: idx })} className="p-1 text-navy-800"><Edit3 size={12} /></button>
                    <button type="button" aria-label={`حذف وحدة ${u.name}`} onClick={() => setAltUnits((p) => p.filter((_, i) => i !== idx))} className="p-1 text-bad"><Trash2 size={12} /></button>
                  </div>
                </div>
              ))}
              {altUnits.length === 0 && <p className="text-[11px] text-muted">اضغط «إضافة وحدة» لتعريف كرتون أو درزن سريعاً.</p>}
            </div>
          )}
        </div>
      </Modal>
      {unitModal && (
        <QuickUnitModal
          companyId={activeCompanyId}
          activityId={sectionCfg.activityId}
          suggestedUnits={sectionCfg.items.suggestedUnits}
          baseUnit={unit}
          basePrice={Number(price) || 0}
          baseCost={Number(cost) || 0}
          currencySymbol={CURRENCIES[company.baseCurrency].symbol}
          unitCatalog={unitCatalog}
          onCatalogChange={setUnitCatalog}
          existingUnits={altUnits}
          otherBarcodes={[...items.map((i) => i.barcode), barcode].filter(Boolean)}
          initialUnit={unitModal.initialUnit}
          editingIndex={unitModal.editingIndex}
          onSave={(saved, idx) => setAltUnits((prev) => idx !== undefined ? prev.map((u, i) => (i === idx ? saved : u)) : [...prev, saved])}
          onClose={() => setUnitModal(null)}
        />
      )}
    </>
  );
}
