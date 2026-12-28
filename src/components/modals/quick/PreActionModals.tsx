"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, FileSpreadsheet, PackageCheck, Plus, RotateCcw, ShoppingBag, ShoppingCart } from "lucide-react";
import { useApp } from "../../AppProvider";
import { Btn, Field, Modal, inputCls } from "../../ui/ui";
import { CURRENCIES, CUR_CODES, localISODate, type CurCode } from "@/lib/format";
import { savePendingPreAction } from "@/lib/quick-forms-store";
import { getEffectiveInvoiceMode, isNavSlugVisible, shouldShowInvoiceModeToggle } from "@/lib/ui-visibility";

/** فورم فاتورة جديدة (Pre-Action Dialog) */
export function InvoicePreModal({ initialOp = "sale", initialPartyId }: {
  initialOp?: "sale" | "purchase";
  initialPartyId?: string;
}) {
  const { warehouses, rates, company, closeModal, openModal, businessProfile, uiMode } = useApp();
  const showModeToggle = shouldShowInvoiceModeToggle(businessProfile);
  const showReturnShortcut = isNavSlugVisible("returns", businessProfile, uiMode);
  const [date, setDate] = useState(localISODate);
  const [invoiceMode, setInvoiceMode] = useState<"items" | "free">(() => getEffectiveInvoiceMode("items", businessProfile));
  const effectiveMode = getEffectiveInvoiceMode(invoiceMode, businessProfile);
  const [payMode, setPayMode] = useState<"cash" | "credit">("credit");
  const [op, setOp] = useState<"sale" | "purchase">(initialOp);
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [rate, setRate] = useState(String(company.baseCurrency === "YER" ? 1 : rates[company.baseCurrency] || 1));
  const [warehouseId, setWarehouseId] = useState(warehouses.find((w) => w.active)?.id ?? "");
  const [note, setNote] = useState("");

  const changeCur = (c: CurCode) => {
    setCur(c);
    setRate(c === company.baseCurrency ? "1" : String(rates[c] || 1));
  };

  const go = () => {
    closeModal();
    openModal({
      kind: op,
      preset: {
        date,
        invoiceMode: effectiveMode,
        payMode,
        cur,
        rate: Number(rate) || 1,
        warehouseId: effectiveMode === "items" ? warehouseId : "",
        note: note.trim(),
        partyId: initialPartyId,
      },
    });
  };

  const openReturnShortcut = () => {
    closeModal();
    openModal({ kind: "return-pre", initialOp: op === "sale" ? "salesReturn" : "purchaseReturn" });
  };

  return (
    <Modal title="تهيئة فاتورة جديدة" subtitle="حدد خيارات الترويسة ثم انتقل مباشرة لشاشة الأصناف" size="md" onClose={closeModal}
      footer={
        <>
          {showReturnShortcut ? (
            <Btn size="sm" variant="outline" onClick={openReturnShortcut}><RotateCcw size={14} /> مردود جديد</Btn>
          ) : <span />}
          <div className="flex gap-2">
            <Btn onClick={closeModal}>إلغاء</Btn>
            <Btn variant="primary" onClick={go}>
              {op === "sale" ? <ShoppingCart size={15} /> : <ShoppingBag size={15} />} عمل فاتورة
            </Btn>
          </div>
        </>
      }>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
        <Field label="نوع العملية">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setOp("sale")}
              className={`h-9 rounded-md border text-xs font-extrabold ${op === "sale" ? "border-ok bg-ok text-white" : "border-line bg-white text-navy-800"}`}>بيع</button>
            <button type="button" onClick={() => setOp("purchase")}
              className={`h-9 rounded-md border text-xs font-extrabold ${op === "purchase" ? "border-blue-mid bg-blue-mid text-white" : "border-line bg-white text-navy-800"}`}>شراء</button>
          </div>
        </Field>
        {showModeToggle && (
          <Field label="نوع الفاتورة">
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => setInvoiceMode("items")}
                className={`h-9 rounded-md border text-xs font-bold ${effectiveMode === "items" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>أصناف</button>
              <button type="button" onClick={() => setInvoiceMode("free")}
                className={`h-9 rounded-md border text-xs font-bold ${effectiveMode === "free" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>حرة</button>
            </div>
          </Field>
        )}
        <Field label="طريقة الدفع" className={showModeToggle ? "" : "sm:col-span-2"}>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setPayMode("cash")}
              className={`h-9 rounded-md border text-xs font-bold ${payMode === "cash" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>نقدي</button>
            <button type="button" onClick={() => setPayMode("credit")}
              className={`h-9 rounded-md border text-xs font-bold ${payMode === "credit" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>آجل</button>
          </div>
        </Field>
        <Field label="العملة">
          <select value={cur} onChange={(e) => changeCur(e.target.value as CurCode)} className={inputCls}>
            {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
          </select>
        </Field>
        <Field label="سعر الصرف">
          <input type="number" step="any" min={0} value={rate} disabled={cur === company.baseCurrency}
            onChange={(e) => setRate(e.target.value)} className={`${inputCls} num disabled:bg-slate-100`} />
        </Field>
        {effectiveMode === "items" && (
          <Field label="المخزن" className="sm:col-span-2">
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
              {warehouses.filter((w) => w.active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="البيان / ملاحظة الترويسة" className="sm:col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري — يظهر في قيد الفاتورة" className={inputCls} />
        </Field>
      </div>
    </Modal>
  );
}

/** فورم مردود جديد (Pre-Action Dialog) */
export function ReturnPreModal({ initialOp = "salesReturn" }: { initialOp?: "salesReturn" | "purchaseReturn" }) {
  const router = useRouter();
  const { warehouses, rates, company, closeModal, toast } = useApp();
  const [date, setDate] = useState(localISODate);
  const [invoiceMode, setInvoiceMode] = useState<"items" | "free">("items");
  const [payMode, setPayMode] = useState<"cash" | "credit">("credit");
  const [op, setOp] = useState<"salesReturn" | "purchaseReturn">(initialOp);
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [rate, setRate] = useState("1");
  const [warehouseId, setWarehouseId] = useState(warehouses.find((w) => w.active)?.id ?? "");
  const [note, setNote] = useState("");

  const changeCur = (c: CurCode) => {
    setCur(c);
    setRate(c === company.baseCurrency ? "1" : String(rates[c] || 1));
  };

  const go = () => {
    savePendingPreAction("return", { date, invoiceMode, payMode, op, cur, rate: Number(rate) || 1, warehouseId, note: note.trim() });
    toast("info", "تم تجهيز ترويسة المردود", op === "salesReturn" ? "مردود بيع" : "مردود شراء");
    closeModal();
    router.push("/returns");
  };

  return (
    <Modal title="تهيئة مردود جديد" subtitle="اختر مردود بيع أو شراء وجهّز الترويسة قبل الدخول" size="md" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={go}><RotateCcw size={15} /> عمل مردود</Btn></div>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
        <Field label="نوع المردود">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setOp("salesReturn")}
              className={`h-9 rounded-md border text-xs font-extrabold ${op === "salesReturn" ? "border-bad bg-bad text-white" : "border-line bg-white text-navy-800"}`}>مردود بيع</button>
            <button type="button" onClick={() => setOp("purchaseReturn")}
              className={`h-9 rounded-md border text-xs font-extrabold ${op === "purchaseReturn" ? "border-amber-600 bg-amber-600 text-white" : "border-line bg-white text-navy-800"}`}>مردود شراء</button>
          </div>
        </Field>
        <Field label="نوع الفاتورة">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setInvoiceMode("items")}
              className={`h-9 rounded-md border text-xs font-bold ${invoiceMode === "items" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>أصناف</button>
            <button type="button" onClick={() => setInvoiceMode("free")}
              className={`h-9 rounded-md border text-xs font-bold ${invoiceMode === "free" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>حرة</button>
          </div>
        </Field>
        <Field label="طريقة التسوية">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setPayMode("cash")}
              className={`h-9 rounded-md border text-xs font-bold ${payMode === "cash" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>نقدي</button>
            <button type="button" onClick={() => setPayMode("credit")}
              className={`h-9 rounded-md border text-xs font-bold ${payMode === "credit" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>آجل</button>
          </div>
        </Field>
        <Field label="العملة">
          <select value={cur} onChange={(e) => changeCur(e.target.value as CurCode)} className={inputCls}>
            {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
          </select>
        </Field>
        <Field label="سعر الصرف">
          <input type="number" step="any" min={0} value={rate} disabled={cur === company.baseCurrency}
            onChange={(e) => setRate(e.target.value)} className={`${inputCls} num disabled:bg-slate-100`} />
        </Field>
        <Field label="المخزن" className="sm:col-span-2">
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
            {warehouses.filter((w) => w.active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </Field>
        <Field label="البيان / سبب المردود" className="sm:col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري — مثال: بضاعة تالفة أو مرتجع عميل" className={inputCls} />
        </Field>
      </div>
    </Modal>
  );
}

/** فورم عرض سعر جديد / طلبية جديدة */
export function QuotePreModal({ kind = "quote", initialCustomerName = "", initialPartyId }: {
  kind?: "quote" | "order";
  initialCustomerName?: string;
  initialPartyId?: string;
}) {
  const router = useRouter();
  const { parties, company, closeModal, openModal, toast } = useApp();
  const [docKind, setDocKind] = useState<"quote" | "order">(kind);
  const [partyId, setPartyId] = useState(initialPartyId ?? "");
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [cur, setCur] = useState<CurCode>(company.baseCurrency);
  const [mode, setMode] = useState<"items" | "free">("items");
  const [note, setNote] = useState("");

  const go = () => {
    const resolvedName = customerName.trim() || parties.find((p) => p.id === partyId)?.name || "";
    savePendingPreAction("quote", { kind: docKind, partyId, customerName: resolvedName, cur, mode, note: note.trim() });
    toast("info", docKind === "quote" ? "تم تجهيز عرض السعر" : "تم تجهيز الطلبية");
    closeModal();
    router.push("/quotes");
  };

  return (
    <Modal title={docKind === "quote" ? "تهيئة عرض سعر جديد" : "تهيئة طلبية جديدة"} size="md" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={go}><FileSpreadsheet size={15} /> {docKind === "quote" ? "إنشاء عرض السعر" : "إنشاء الطلبية"}</Btn></div>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="نوع المستند" className="sm:col-span-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setDocKind("quote")}
              className={`h-9 rounded-md border text-xs font-extrabold ${docKind === "quote" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>عرض سعر جديد</button>
            <button type="button" onClick={() => setDocKind("order")}
              className={`h-9 rounded-md border text-xs font-extrabold ${docKind === "order" ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>طلبية جديدة</button>
          </div>
        </Field>
        <Field label="اختر عميلاً (اختياري)">
          <div className="flex gap-1.5">
            <select value={partyId} onChange={(e) => {
              setPartyId(e.target.value);
              const found = parties.find((p) => p.id === e.target.value);
              if (found) setCustomerName(found.name);
            }} className={inputCls}>
              <option value="">عميل جديد / غير مسجل…</option>
              {parties.filter((p) => p.active !== false).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button
              type="button"
              title="إضافة عميل جديد"
              aria-label="إضافة عميل جديد"
              onClick={() => openModal({ kind: "quick-account", defaultKind: "customer", onCreated: (id) => { setPartyId(id); } })}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-white text-navy-800 hover:bg-surface-2"
            >
              <Plus size={15} />
            </button>
          </div>
        </Field>
        <Field label="اسم العميل">
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="يُعبأ تلقائياً من الكشف إن وجد" className={inputCls} />
        </Field>
        {docKind === "quote" && (
          <Field label="العملة">
            <select value={cur} onChange={(e) => setCur(e.target.value as CurCode)} className={inputCls}>
              {CUR_CODES.map((c) => <option key={c} value={c}>{CURRENCIES[c].name} ({c})</option>)}
            </select>
          </Field>
        )}
        <Field label="نوع الفاتورة" className={docKind === "order" ? "sm:col-span-2" : ""}>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setMode("items")}
              className={`h-9 rounded-md border text-xs font-bold ${mode === "items" ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-white text-navy-800"}`}>أصناف</button>
            <button type="button" onClick={() => setMode("free")}
              className={`h-9 rounded-md border text-xs font-bold ${mode === "free" ? "border-blue-mid bg-blue-soft text-blue-mid" : "border-line bg-white text-navy-800"}`}>حرة</button>
          </div>
        </Field>
        <Field label="البيان" className="sm:col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="شروط التسليم أو صلاحية العرض…" className={inputCls} />
        </Field>
      </div>
    </Modal>
  );
}

/** فورمات السندات المخزنية (توريد / صرف / تحويل مخزني) */
export function StockVoucherPreModal({ initialKind = "stockIn" }: {
  initialKind?: "stockIn" | "stockOut" | "transfer";
}) {
  const router = useRouter();
  const { warehouses, closeModal, toast } = useApp();
  const activeWh = warehouses.filter((w) => w.active);
  const [kind, setKind] = useState<"stockIn" | "stockOut" | "transfer">(initialKind);
  const [warehouseId, setWarehouseId] = useState(activeWh[0]?.id ?? "");
  const [toWarehouseId, setToWarehouseId] = useState(activeWh[1]?.id ?? activeWh[0]?.id ?? "");
  const [note, setNote] = useState("");

  const titles = { stockIn: "سند توريد مخزني", stockOut: "سند صرف مخزني", transfer: "تحويل بين المخازن" };

  const go = () => {
    savePendingPreAction("stock-voucher", { kind, warehouseId, toWarehouseId: kind === "transfer" ? toWarehouseId : undefined, note: note.trim() });
    toast("info", `تم تجهيز ${titles[kind]}`);
    closeModal();
    router.push("/inventory");
  };

  return (
    <Modal title={titles[kind]} subtitle="اختر نوع السند المخزني والمستودع ثم تابع لإدخال الأصناف" size="md" onClose={closeModal}
      footer={<div className="ms-auto flex gap-2"><Btn onClick={closeModal}>إلغاء</Btn><Btn variant="primary" onClick={go}>{kind === "transfer" ? <ArrowLeftRight size={15} /> : <PackageCheck size={15} />} إنشاء السند</Btn></div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-1.5">
          {(["stockIn", "stockOut", "transfer"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)}
              className={`h-9 rounded-md border text-xs font-extrabold ${kind === k ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-white text-navy-800"}`}>
              {k === "stockIn" ? "توريد مخزني" : k === "stockOut" ? "صرف مخزني" : "تحويل مخزني"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={kind === "transfer" ? "من مخزن" : "المخزن"} className={kind === "transfer" ? "" : "sm:col-span-2"}>
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
              {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          {kind === "transfer" && (
            <Field label="إلى مخزن">
              <select value={toWarehouseId} onChange={(e) => setToWarehouseId(e.target.value)} className={inputCls}>
                {activeWh.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        <Field label="البيان">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="وصف الحركة المخزنية…" className={inputCls} />
        </Field>
      </div>
    </Modal>
  );
}
