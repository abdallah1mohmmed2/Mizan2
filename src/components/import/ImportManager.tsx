"use client";

import { useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Panel } from "@/components/ui/ui";
import { validateAccountCsv, validateItemCsv, validatePartyCsv } from "@/lib/batch3-erp";
import { readXlsxToCsv } from "@/lib/xlsx-reader";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import { downloadCsv } from "@/lib/reports";
import type { Account, Item, Party } from "@/lib/demo-data";

type TargetKind = "accounts" | "parties" | "items";

export function ImportManager() {
  const { activeCompanyId, businessProfile, accounts, parties, items, importAccountsBatch, importPartiesBatch, importItemsBatch, toast } = useApp();
  const [kind, setKind] = useState<TargetKind>("items");
  const [fileName, setFileName] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [accPreview, setAccPreview] = useState<Account[]>([]);
  const [partyPreview, setPartyPreview] = useState<Omit<Party, "id">[]>([]);
  const [itemPreview, setItemPreview] = useState<Omit<Item, "sold" | "prevSold">[]>([]);

  const clearPreview = () => { setErrors([]); setAccPreview([]); setPartyPreview([]); setItemPreview([]); setFileName(""); };

  const downloadTemplate = () => {
    if (kind === "accounts") {
      downloadCsv("template-accounts.csv", ["code", "name", "type", "parent", "currency"], [
        ["5211", "صيانة ومرافق", "expense", "52", ""],
        ["1114", "صندوق فرعي", "asset", "11", "YER"],
      ]);
    } else if (kind === "parties") {
      downloadCsv("template-parties.csv", ["name", "kind", "city", "phone", "limit", "currency"], [
        ["شركة النور التجارية", "customer", "صنعاء", "777000111", "5000000", ""],
        ["مصنع الخير", "supplier", "عدن", "733000222", "0", "SAR"],
      ]);
    } else {
      downloadCsv("template-items.csv", ["code", "name", "unit", "cost", "price", "reorder", "barcode", "activityId"], [
        ["ITM-101", "أرز بسمتي 10 كجم", "كيس", "12000", "14500", "20", "6281000001011", businessProfile.id],
        ["ITM-102", "زيت طبخ 1 لتر", "كرتون", "8500", "10200", "15", "6281000001028", businessProfile.id],
      ]);
    }
  };

  const handleFile = async (file: File | undefined) => {
    clearPreview();
    if (!file) return;
    setFileName(file.name);
    let text = "";
    try {
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        const buf = await file.arrayBuffer();
        const parsed = await readXlsxToCsv(buf);
        text = parsed.csv;
      } else {
        text = await file.text();
      }
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "تعذرت قراءة الملف المختار."]);
      return;
    }
    if (kind === "accounts") {
      const res = validateAccountCsv(text, accounts);
      setAccPreview(res.validRows);
      setErrors(res.errors);
    } else if (kind === "parties") {
      const res = validatePartyCsv(text, parties);
      setPartyPreview(res.validRows);
      setErrors(res.errors);
    } else {
      const res = validateItemCsv(text, items, {
        activeActivityId: businessProfile.id,
        itemMeta: loadAllItemMeta(activeCompanyId),
      });
      setItemPreview(res.validRows);
      setErrors(res.errors);
    }
  };

  const validCount = kind === "accounts" ? accPreview.length : kind === "parties" ? partyPreview.length : itemPreview.length;

  const commitImport = () => {
    if (kind === "accounts") {
      const res = importAccountsBatch(accPreview);
      if (!res.ok) { toast("error", "تعذر الاستيراد", res.error); return; }
      toast("success", "تم استيراد الحسابات", `أُضيف ${res.imported} حساب جديد إلى الدليل.`);
    } else if (kind === "parties") {
      const res = importPartiesBatch(partyPreview);
      if (!res.ok) { toast("error", "تعذر الاستيراد", res.error); return; }
      toast("success", "تم استيراد الأطراف", `أُضيف ${res.imported} عميل/مورد جديد.`);
    } else {
      const res = importItemsBatch(itemPreview);
      if (!res.ok) { toast("error", "تعذر الاستيراد", res.error); return; }
      toast("success", "تم استيراد الأصناف", `أُضيف ${res.imported} صنف جديد.`);
    }
    clearPreview();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">استيراد البيانات (CSV)</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">مركز استيراد البيانات (CSV)</h1>
        <p className="text-xs text-muted">استيراد جماعي آمن لدليل الحسابات والعملاء والموردين والأصناف مع فحص التكرار والأخطاء قبل الاعتماد.</p>
      </header>

      <Panel title="اختيار نوع البيانات وتحميل القالب" icon={<FileSpreadsheet size={17} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {([["items", "الأصناف"], ["parties", "العملاء والموردون"], ["accounts", "دليل الحسابات"]] as const).map(([k, label]) => (
            <Btn key={k} variant={kind === k ? "primary" : "secondary"} onClick={() => { setKind(k); clearPreview(); }}>{label}</Btn>
          ))}
          <Btn variant="outline" className="ms-auto" onClick={downloadTemplate}><Download size={15} /> تنزيل قالب CSV</Btn>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-paper p-6 text-center hover:border-blue-mid">
          <Upload size={24} className="text-blue-mid" />
          <span className="text-sm font-bold text-navy-900">{fileName || "اختر ملف Excel (.xlsx) أو CSV (UTF-8)"}</span>
          <span className="text-xs text-muted">تتم قراءة ملفات Excel (.xlsx) الثنائية وملفات CSV والتحقق منها محلياً دون رفع أي ملف لأي خادم خارجي</span>
          <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
        </label>

        <ErrorList errors={errors} />

        {validCount > 0 && (
          <div className="space-y-3 rounded-lg border border-green-200 bg-ok-soft/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ok">
                <CheckCircle2 size={18} /> صفوف صالحة وجاهزة للاستيراد: <Badge tone="green">{validCount}</Badge>
              </div>
              <Btn variant="success" onClick={commitImport}><Upload size={14} /> اعتماد الاستيراد ({validCount})</Btn>
            </div>
            <div className="max-h-56 overflow-y-auto rounded bg-white p-2 text-xs scroll-thin">
              {kind === "accounts" && accPreview.slice(0, 20).map((a) => <div key={a.code} className="border-b border-line py-1">{a.code} – {a.name} ({a.type})</div>)}
              {kind === "parties" && partyPreview.slice(0, 20).map((p, i) => <div key={i} className="border-b border-line py-1">{p.name} – {p.kind === "customer" ? "عميل" : "مورد"} ({p.city})</div>)}
              {kind === "items" && itemPreview.slice(0, 20).map((it) => (
                <div key={it.code} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-1">
                  <span>{it.code} – {it.name} ({it.unit})</span>
                  <Badge tone="blue" className="text-[10px]"><span dir="ltr">{it.activityId ?? businessProfile.id}</span></Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
