"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Factory, Play, Plus, Power, Printer, Search, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  countHiddenOtherActivityItems,
  filterItemsByActivity,
} from "@/lib/activity-isolation";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import { downloadCsv } from "@/lib/reports";
import { CURRENCIES, fmtDate, localISODate } from "@/lib/format";

interface CompDraft { itemCode: string; quantity: string }

export function ManufacturingManager() {
  const { activeCompanyId, businessProfile, items, warehouses, boms, productionOrders, company, money, addBom, setBomActive, executeProductionOrder, openModal, toast } = useApp();
  const [metaRev, setMetaRev] = useState(0);
  useEffect(() => {
    const sync = () => setMetaRev((v) => v + 1);
    window.addEventListener("mizan-item-meta-updated", sync);
    return () => window.removeEventListener("mizan-item-meta-updated", sync);
  }, []);
  const itemMeta = useMemo(() => {
    void metaRev;
    return loadAllItemMeta(activeCompanyId);
  }, [activeCompanyId, metaRev]);
  const scopedItems = useMemo(
    () => filterItemsByActivity(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const hiddenOtherCount = useMemo(
    () => countHiddenOtherActivityItems(items, itemMeta, businessProfile.id),
    [items, itemMeta, businessProfile.id],
  );
  const activeWarehouses = useMemo(() => warehouses.filter((w) => w.active), [warehouses]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [finishedItemCode, setFinishedItemCode] = useState("");
  const [outputQty, setOutputQty] = useState("1");
  const [overheadCost, setOverheadCost] = useState("0");
  const [components, setComponents] = useState<CompDraft[]>([{ itemCode: "", quantity: "1" }]);
  const [errors, setErrors] = useState<string[]>([]);

  const [selectedBomId, setSelectedBomId] = useState("");
  const [batches, setBatches] = useState("1");
  const [warehouseId, setWarehouseId] = useState(() => activeWarehouses[0]?.id ?? "");
  const [prodDate, setProdDate] = useState(localISODate);
  const [orderSearch, setOrderSearch] = useState("");

  const baseSym = CURRENCIES[company.baseCurrency].symbol;
  const activeBoms = boms.filter((b) => b.active);
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return productionOrders.filter((o) => !q || `${o.no} ${o.bomName}`.toLowerCase().includes(q));
  }, [productionOrders, orderSearch]);

  const exportOrdersCsv = () => {
    downloadCsv(
      `production-orders-${localISODate()}`,
      ["رقم الأمر", "التاريخ", "القائمة", "الكمية المنتجة", "تكلفة الخام", "غير مباشرة", "الإجمالي"],
      filteredOrders.map((o) => [o.no, o.date, o.bomName, o.outputQty, o.rawCost, o.overheadCost, o.totalCost]),
    );
  };

  const submitBom = () => {
    const parsedComps = components
      .filter((c) => c.itemCode)
      .map((c) => ({ itemCode: c.itemCode, quantity: Number(c.quantity) }));
    const res = addBom({
      code, name, finishedItemCode,
      outputQty: Number(outputQty),
      overheadCost: Number(overheadCost) || 0,
      components: parsedComps,
    });
    if (!res.ok) { setErrors([res.error ?? "تعذر حفظ قائمة المواد."]); return; }
    setErrors([]);
    setCode("");
    setName("");
    setFinishedItemCode("");
    setOutputQty("1");
    setOverheadCost("0");
    setComponents([{ itemCode: "", quantity: "1" }]);
    toast("success", "تم إنشاء قائمة المواد (BOM)");
  };

  const runProduction = () => {
    const res = executeProductionOrder(selectedBomId || activeBoms[0]?.id, Number(batches), warehouseId || activeWarehouses[0]?.id, prodDate);
    if (!res.ok) { toast("error", "تعذر تنفيذ أمر الإنتاج", res.error); return; }
    toast("success", "تم تنفيذ أمر الإنتاج بنجاح", `رقم الأمر ${res.order?.no} – إنتاج ${res.order?.outputQty} وحدة بتكلفة ${money(res.order?.totalCost ?? 0)}`);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — التصنيع وأوامر الإنتاج</div>
        <div className="text-xs">عدد أوامر الإنتاج: {filteredOrders.length}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">المخزون / <span className="font-bold text-navy-800">التصنيع وقوائم المواد</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">التصنيع وقوائم المواد (BOM)</h1>
          <p className="text-xs text-muted">تعريف وصفات الإنتاج وصرف المواد الخام وإضافة المنتج التام مع تحميل المصاريف غير المباشرة بقيد مزدوج متوازن.</p>
        </div>
        <div className="no-print flex flex-wrap gap-1.5">
          <Btn size="sm" onClick={exportOrdersCsv} disabled={filteredOrders.length === 0}><Download size={14} /> تصدير CSV</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
        </div>
      </header>

      <Panel
        className="no-print"
        title={hiddenOtherCount > 0 ? `إنشاء قائمة مواد (BOM) · معزول (${hiddenOtherCount} مخفي)` : "إنشاء قائمة مواد (BOM)"}
        icon={<Plus size={16} className="text-blue-mid" />}
        bodyClass="p-4 space-y-3"
      >
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="رمز القائمة"><input value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} num`} placeholder="BOM-01" /></Field>
          <Field label="اسم الوصفة / المنتج"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="خلطة أو منتج مجمّع" /></Field>
          <Field label="الصنف النهائي">
            <select value={finishedItemCode} onChange={(e) => setFinishedItemCode(e.target.value)} className={inputCls}>
              <option value="">اختر المنتج النهائي…</option>
              {scopedItems.map((it) => <option key={it.code} value={it.code}>{it.code} – {it.name}</option>)}
            </select>
          </Field>
          <Field label="الكمية الناتجة لكل دفعة"><input type="number" min="0" step="any" value={outputQty} onChange={(e) => setOutputQty(e.target.value)} className={`${inputCls} num`} /></Field>
          <Field label={`مصاريف تصنيع غير مباشرة (${baseSym})`}><input type="number" min="0" step="any" value={overheadCost} onChange={(e) => setOverheadCost(e.target.value)} className={`${inputCls} num`} /></Field>
        </div>

        <div className="space-y-2 rounded-lg border border-line bg-slate-50/60 p-3">
          <div className="text-xs font-bold text-navy-900">المكونات الخام المطلوبة لكل دفعة:</div>
          {components.map((comp, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <select value={comp.itemCode} onChange={(e) => setComponents((prev) => prev.map((c, i) => i === idx ? { ...c, itemCode: e.target.value } : c))} className={`${inputCls} min-w-[220px] flex-1`}>
                <option value="">اختر مادة خام…</option>
                {scopedItems.filter((it) => it.code !== finishedItemCode).map((it) => <option key={it.code} value={it.code}>{it.code} – {it.name} ({money(it.cost)})</option>)}
              </select>
              <input type="number" min="0" step="any" value={comp.quantity} onChange={(e) => setComponents((prev) => prev.map((c, i) => i === idx ? { ...c, quantity: e.target.value } : c))} className={`${inputCls} num w-28`} placeholder="الكمية" />
              <Btn size="sm" variant="ghost" disabled={components.length <= 1} onClick={() => setComponents((prev) => prev.filter((_, i) => i !== idx))}><Trash2 size={14} className="text-bad" /></Btn>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2 pt-1">
            <Btn size="sm" onClick={() => setComponents((prev) => [...prev, { itemCode: "", quantity: "1" }])}><Plus size={13} /> إضافة مكون</Btn>
            <Btn variant="primary" onClick={submitBom}>حفظ قائمة المواد</Btn>
          </div>
        </div>
      </Panel>

      <Panel className="no-print" title="تنفيذ أمر إنتاج" icon={<Play size={16} className="text-blue-mid" />} bodyClass="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <Field label="قائمة المواد (BOM)" className="lg:col-span-2">
            <select value={selectedBomId} onChange={(e) => setSelectedBomId(e.target.value)} className={inputCls}>
              <option value="">اختر قائمة المواد…</option>
              {activeBoms.map((b) => <option key={b.id} value={b.id}>{b.code} – {b.name} (ينتج {b.outputQty})</option>)}
            </select>
          </Field>
          <Field label="المستودع">
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className={inputCls}>
              {activeWarehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <Field label="عدد الدفعات / التاريخ">
            <div className="flex gap-1.5">
              <input type="number" min="1" step="any" value={batches} onChange={(e) => setBatches(e.target.value)} className={`${inputCls} num w-20`} />
              <input type="date" value={prodDate} onChange={(e) => setProdDate(e.target.value)} className={inputCls} />
            </div>
          </Field>
          <Btn variant="success" disabled={activeBoms.length === 0} onClick={runProduction}><Play size={14} /> تشغيل أمر الإنتاج</Btn>
        </div>
      </Panel>

      <Panel title={`قوائم المواد المسجلة (${boms.length})`} icon={<Factory size={16} className="text-blue-mid" />}>
        <div className="divide-y divide-line md:hidden">
          {boms.map((b) => (
            <div key={b.id} className="space-y-1.5 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="num font-bold text-blue-mid" dir="ltr">{b.code}</span>
                <Badge tone={b.active ? "green" : "gray"}>{b.active ? "نشط" : "موقوف"}</Badge>
              </div>
              <div className="font-bold text-navy-900">{b.name}</div>
              <div className="text-[11px] text-muted">المنتج: {items.find((i) => i.code === b.finishedItemCode)?.name ?? b.finishedItemCode} · {b.components.length} مكونات</div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px]">الناتج: <b className="num">{b.outputQty}</b> · غير مباشرة: <b className="num">{money(b.overheadCost)}</b></span>
                <Btn size="sm" variant="ghost" onClick={() => setBomActive(b.id, !b.active)}><Power size={13} /></Btn>
              </div>
            </div>
          ))}
          {boms.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد قوائم مواد مسجلة بعد.</div>}
        </div>
        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[700px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">الرمز</th>
                <th className="px-3 py-2 text-start">القائمة</th>
                <th className="px-3 py-2 text-start">المنتج النهائي</th>
                <th className="px-3 py-2 text-center">المكونات</th>
                <th className="px-3 py-2 text-end">الكمية الناتجة</th>
                <th className="px-3 py-2 text-end">تكلفة غير مباشرة</th>
                <th className="px-3 py-2 text-center">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {boms.map((b) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{b.code}</td>
                  <td className="px-3 py-2 font-bold">{b.name}</td>
                  <td className="px-3 py-2">{items.find((i) => i.code === b.finishedItemCode)?.name ?? b.finishedItemCode}</td>
                  <td className="num px-3 py-2 text-center">{b.components.length}</td>
                  <td className="num px-3 py-2 text-end">{b.outputQty}</td>
                  <td className="num px-3 py-2 text-end">{money(b.overheadCost)}</td>
                  <td className="px-3 py-2 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <Badge tone={b.active ? "green" : "gray"}>{b.active ? "نشط" : "موقوف"}</Badge>
                      <Btn className="no-print" size="sm" variant="ghost" onClick={() => setBomActive(b.id, !b.active)}><Power size={13} /></Btn>
                    </div>
                  </td>
                </tr>
              ))}
              {boms.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">لا توجد قوائم مواد مسجلة بعد.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title={`سجل أوامر الإنتاج المنفذة (${filteredOrders.length})`} icon={<Factory size={16} className="text-blue-mid" />}>
        <div className="no-print border-b border-line p-3">
          <div className="relative max-w-sm">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث برقم الأمر أو اسم القائمة…" />
          </div>
        </div>
        <div className="divide-y divide-line md:hidden">
          {filteredOrders.map((o) => (
            <div key={o.id} className="space-y-1.5 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="num font-bold text-blue-mid" dir="ltr">{o.no}</span>
                <span className="num text-[11px] text-muted">{fmtDate(o.date)}</span>
              </div>
              <div className="font-bold text-navy-900">{o.bomName}</div>
              <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                <span>الكمية: <b className="num text-ink">{o.outputQty}</b></span>
                <span>الإجمالي: <b className="num text-navy-900">{money(o.totalCost)}</b></span>
              </div>
              <div className="flex justify-end gap-1 pt-1">
                <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: o.issueEntryId })}>صرف خام</Btn>
                <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: o.receiptEntryId })}>إضافة تام</Btn>
              </div>
            </div>
          ))}
          {filteredOrders.length === 0 && <div className="p-6 text-center text-xs text-muted">لا توجد أوامر إنتاج مطابقة.</div>}
        </div>
        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[780px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">رقم الأمر</th>
                <th className="px-3 py-2 text-start">التاريخ</th>
                <th className="px-3 py-2 text-start">القائمة</th>
                <th className="px-3 py-2 text-end">الكمية المنتجة</th>
                <th className="px-3 py-2 text-end">تكلفة الخام</th>
                <th className="px-3 py-2 text-end">غير مباشرة</th>
                <th className="px-3 py-2 text-end">الإجمالي</th>
                <th className="no-print px-3 py-2 text-center">القيود</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((o) => (
                <tr key={o.id} className="border-t border-line">
                  <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{o.no}</td>
                  <td className="num px-3 py-2 text-xs">{fmtDate(o.date)}</td>
                  <td className="px-3 py-2">{o.bomName}</td>
                  <td className="num px-3 py-2 text-end font-bold">{o.outputQty}</td>
                  <td className="num px-3 py-2 text-end">{money(o.rawCost)}</td>
                  <td className="num px-3 py-2 text-end">{money(o.overheadCost)}</td>
                  <td className="num px-3 py-2 text-end font-extrabold">{money(o.totalCost)}</td>
                  <td className="no-print px-3 py-2 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: o.issueEntryId })}>صرف خام</Btn>
                      <Btn size="sm" variant="ghost" onClick={() => openModal({ kind: "entry", id: o.receiptEntryId })}>إضافة تام</Btn>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredOrders.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">لا توجد أوامر إنتاج مطابقة.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
