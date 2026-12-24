"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { Contacts } from "@skektec/capacitor-contacts";
import { ChevronDown, ChevronUp, Contact, Edit3, PackagePlus, Plus, Trash2, UserPlus } from "lucide-react";
import { useApp } from "../../AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, inputCls } from "../../ui/ui";
import { CURRENCIES, CUR_CODES, localISODate, round2, type CurCode } from "@/lib/format";
import { loadUnitCatalog, saveItemMeta, type AltUnit } from "@/lib/items-pos-store";
import { savePartyExtra, savePendingPreAction } from "@/lib/quick-forms-store";
import { QuickUnitModal } from "@/components/inventory/QuickUnitModal";

type AccKind = "customer" | "supplier" | "employee" | "expense" | "other";

const KIND_LABELS: Record<AccKind, string> = {
  customer: "عميل",
  supplier: "مورد",
  employee: "موظف",
  expense: "مصروف",
  other: "أخرى",
};

/** فورم إضافة حساب جديد موحّد (عميل / مورد / موظف / مصروف / أخرى) */
export function QuickAccountModal({ defaultKind = "customer" }: { defaultKind?: AccKind }) {
  const router = useRouter();
  const {
    activeCompanyId, company, accounts, parties, rates,
    addParty, addEmployee, addAccount, submitEntry, closeModal, toast,
  } = useApp();

  const [kind, setKind] = useState<AccKind>(defaultKind);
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

  const importContact = async () => {
    try {
      // Use the native Android/iOS picker in the installed Capacitor app.
      // The browser Contact Picker remains a progressive enhancement for supported browsers.
      if (Capacitor.isNativePlatform()) {
        const picked = await Contacts.pickContact({
          multiple: false,
          fields: ["displayName", "givenName", "middleName", "familyName", "phoneNumbers"],
        });
        const contact = picked.contacts?.[0];
        if (!contact) {
          toast("info", "لم يتم اختيار جهة اتصال.");
          return;
        }
        const contactName =
          contact.displayName?.trim() ||
          [contact.givenName, contact.middleName, contact.familyName]
            .filter((part): part is string => Boolean(part?.trim()))
            .join(" ")
            .trim();
        const contactPhone = contact.phoneNumbers?.find((item) => item.value?.trim())?.value?.trim();
        if (contactName) setName(contactName);
        if (contactPhone) setPhone(contactPhone);
        if (!contactName && !contactPhone) {
          toast("warn", "جهة الاتصال المحددة لا تحتوي على اسم أو رقم هاتف.");
          return;
        }
        toast("success", "تم استيراد جهة الاتصال", contactName || contactPhone);
        return;
      }

      const nav = typeof navigator !== "undefined" ? (navigator as unknown as {
        contacts?: { select: (props: string[], opts?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>> };
      }) : undefined;
      if (!nav?.contacts?.select) {
        toast("info", "اختيار جهات الاتصال غير مدعوم في هذا المتصفح. افتح التطبيق على Android أو أدخل البيانات يدوياً.");
        return;
      }
      const picked = await nav.contacts.select(["name", "tel"], { multiple: false });
      if (picked[0]) {
        if (picked[0].name?.[0]) setName(picked[0].name[0]);
        if (picked[0].tel?.[0]) setPhone(picked[0].tel[0]);
        toast("success", "تم استيراد جهة الاتصال");
      }
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === "OS-PLUG-CONT-0006") {
        toast("info", "تم إغلاق قائمة جهات الاتصال دون اختيار.");
      } else if (code === "OS-PLUG-CONT-0020") {
        toast("warn", "لم يتم منح إذن الوصول إلى جهات الاتصال. اسمح بالإذن ثم أعد المحاولة.");
      } else {
        toast("error", "تعذر فتح جهات الاتصال", error instanceof Error ? error.message : "تحقق من إذن جهات الاتصال ثم حاول مجدداً.");
      }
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
      if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الحساب."]); return; }

      savePartyExtra(activeCompanyId, cleanName, { groupName: groupName.trim(), address: address.trim(), notes: notes.trim(), countryCode, accountType: kind });

      if (openAmt > 0) {
        const controlAcc = kind === "customer" ? "1121" : "2101";
        submitEntry({
          date: localISODate(),
          type: "opening",
          cur: openingCur,
          rate,
          auto: false,
          desc: `رصيد افتتاحي — ${KIND_LABELS[kind]}: ${cleanName}`,
          lines: openingDir === "dr"
            ? [{ acc: controlAcc, dr: openAmt, cr: 0, memo: cleanName }, { acc: "3101", dr: 0, cr: openAmt, memo: cleanName }]
            : [{ acc: "3101", dr: openAmt, cr: 0, memo: cleanName }, { acc: controlAcc, dr: 0, cr: openAmt, memo: cleanName }],
        }, "post");
      }

      toast("success", `تم إضافة ${KIND_LABELS[kind]} جديد`, openAmt > 0 ? `${cleanName} مع قيد افتتاحي متوازن` : cleanName);
      closeModal();
      if (openStatement) {
        const newlyAdded = parties.find((p) => p.name === cleanName);
        if (newlyAdded) savePendingPreAction("statement-party", newlyAdded.id);
        router.push("/parties");
      }
      return;
    }

    if (kind === "employee") {
      const code = `E-${String(Math.floor(Math.random() * 900) + 100)}`;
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
    const prefix = kind === "expense" ? "52" : "12";
    let seq = 11;
    let code = `${prefix}${seq}`;
    while (accounts.some((a) => a.code === code)) { seq += 1; code = `${prefix}${seq}`; }
    const res = addAccount({
      code,
      name: cleanName,
      type: kind === "expense" ? "expense" : "asset",
      parent: kind === "expense" ? "52" : "1",
      leaf: true,
      cur: openingCur,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة الحساب."]); return; }
    if (openAmt > 0) {
      submitEntry({
        date: localISODate(),
        type: "opening",
        cur: openingCur,
        rate,
        auto: false,
        desc: `رصيد افتتاحي — ${cleanName}`,
        lines: openingDir === "dr"
          ? [{ acc: code, dr: openAmt, cr: 0, memo: cleanName }, { acc: "3101", dr: 0, cr: openAmt, memo: cleanName }]
          : [{ acc: "3101", dr: openAmt, cr: 0, memo: cleanName }, { acc: code, dr: 0, cr: openAmt, memo: cleanName }],
      }, "post");
    }
    toast("success", `تم إضافة حساب ${KIND_LABELS[kind]}`, `${code} – ${cleanName}`);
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
            <select value={kind} onChange={(e) => setKind(e.target.value as AccKind)} className={inputCls}>
              {(Object.keys(KIND_LABELS) as AccKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
            </select>
          </Field>
          <Field label="المجموعة الفرعية (اختياري)">
            <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="مثال: عملاء آجل / موردو جملة" className={inputCls} />
          </Field>
        </div>

        <Field label="اسم الحساب *">
          <div className="flex gap-1.5">
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={`اسم ${KIND_LABELS[kind]}…`} className={inputCls} />
            <button type="button" onClick={() => void importContact()} title="استيراد من جهات الاتصال" aria-label="استيراد من جهات الاتصال"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-navy-50">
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

        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          <div className="mb-2 text-xs font-extrabold text-amber-900">الرصيد الافتتاحي (اختياري)</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px_auto]">
            <input type="number" min={0} step="any" value={openingAmount} onChange={(e) => setOpeningAmount(e.target.value)} placeholder="0.00" className={`${inputCls} num`} />
            <select value={openingCur} onChange={(e) => setOpeningCur(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" onClick={() => setOpeningDir("dr")} className={`h-9 rounded-md border px-3 text-xs font-bold ${openingDir === "dr" ? "border-bad bg-bad text-white" : "border-line bg-white"}`}>عليه</button>
              <button type="button" onClick={() => setOpeningDir("cr")} className={`h-9 rounded-md border px-3 text-xs font-bold ${openingDir === "cr" ? "border-ok bg-ok text-white" : "border-line bg-white"}`}>له</button>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-amber-800">عند إدخال مبلغ أكبر من صفر يُنشئ النظام قيداً افتتاحياً متوازناً مقابل رأس المال (3101).</p>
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
  onCreated?: (code: string) => void;
}) {
  const { activeCompanyId, company, items, addItem, closeModal, toast } = useApp();
  const [barcode, setBarcode] = useState(initialBarcode);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("عام");
  const [unit, setUnit] = useState("قطعة");
  const [cost, setCost] = useState("0");
  const [price, setPrice] = useState("0");
  const [altUnits, setAltUnits] = useState<AltUnit[]>([]);
  const [unitCatalog, setUnitCatalog] = useState<string[]>(() => loadUnitCatalog(activeCompanyId));
  const [unitModal, setUnitModal] = useState<{ initialUnit?: AltUnit; editingIndex?: number } | null>(null);
  const [showBarcode, setShowBarcode] = useState(Boolean(initialBarcode));
  const [showMore, setShowMore] = useState(false);
  const [showUnits, setShowUnits] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const save = () => {
    if (!name.trim()) { setErrors(["اسم الصنف مطلوب."]); return; }
    const costNum = Number(cost) || 0;
    const priceNum = Number(price) || 0;
    if (costNum < 0 || priceNum < 0) { setErrors(["الأسعار يجب أن تكون صفراً أو أكبر."]); return; }

    let seq = items.length + 1;
    let code = `IT-${String(seq).padStart(4, "0")}`;
    while (items.some((i) => i.code === code)) { seq += 1; code = `IT-${String(seq).padStart(4, "0")}`; }

    const res = addItem({
      code,
      barcode: barcode.trim(),
      name: `${name.trim()}${category.trim() && category.trim() !== "عام" ? ` (${category.trim()})` : ""}`,
      unit: unit.trim() || "قطعة",
      cost: costNum,
      price: priceNum,
      stock: 0,
      reorder: 5,
      ...(altUnits.length ? { altUnits } : {}),
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر حفظ الصنف."]); return; }
    if (altUnits.length || (category.trim() && category.trim() !== "عام")) {
      saveItemMeta(activeCompanyId, code, {
        ...(category.trim() && category.trim() !== "عام" ? { category: category.trim() } : {}),
        ...(altUnits.length ? { altUnits } : {}),
      });
    }
    toast("success", "تم إضافة الصنف السريع", `${code} – ${name.trim()}`);
    if (onCreated) onCreated(code);
    closeModal();
  };

  return (
    <>
      <Modal title="إضافة صنف سريع" subtitle="أضف الصنف دون مغادرة الفاتورة أو الكاشير" size="sm" onClose={closeModal}
        footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={save}><PackagePlus size={15} /> حفظ وإضافة للفاتورة فوراً</Btn></div>}>
        <ErrorList errors={errors} />
        <div className="space-y-3">
          <Field label="اسم الصنف *">
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="مثال: سكر الأسرة 5 كجم" className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="سعر التكلفة"><input type="number" min={0} step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={`${inputCls} num`} /></Field>
            <Field label="سعر البيع"><input type="number" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} className={`${inputCls} num font-bold`} /></Field>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button type="button" onClick={() => setShowBarcode((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-bold ${showBarcode ? "border-navy-800 bg-navy-800 text-white" : barcode.trim() ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-slate-50 text-navy-800"}`}>
              {showBarcode ? <ChevronUp size={13} /> : <ChevronDown size={13} />} الباركود
            </button>
            <button type="button" onClick={() => setShowMore((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-bold ${showMore ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-slate-50 text-navy-800"}`}>
              {showMore ? <ChevronUp size={13} /> : <ChevronDown size={13} />} القسم والوحدة
            </button>
            <button type="button" onClick={() => setShowUnits((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 font-bold ${showUnits ? "border-navy-800 bg-navy-800 text-white" : altUnits.length ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-slate-50 text-navy-800"}`}>
              {showUnits ? <ChevronUp size={13} /> : <ChevronDown size={13} />} وحدات إضافية{altUnits.length ? ` (${altUnits.length})` : ""}
            </button>
          </div>
          {showBarcode && (
            <Field label="الباركود (اختياري / تلقائي من الماسح)">
              <input value={barcode} onChange={(e) => setBarcode(e.target.value)} dir="ltr" placeholder="6281000..." className={`${inputCls} num`} />
            </Field>
          )}
          {showMore && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-slate-50 p-2.5">
              <Field label="القسم / الفئة"><input value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} /></Field>
              <Field label="الوحدة الأساسية">
                <input value={unit} onChange={(e) => setUnit(e.target.value)} list="mizan-quick-item-units" className={inputCls} />
                <datalist id="mizan-quick-item-units">{unitCatalog.map((u) => <option key={u} value={u} />)}</datalist>
              </Field>
            </div>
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
