"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Building, Cloud, Coins, DatabaseBackup, GitBranch, Grid3X3, MessageSquare,
  Palette, Printer, RotateCcw, ScrollText, Send, ShieldCheck, SlidersHorizontal, Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, Field, Panel, inputCls } from "@/components/ui/ui";
import {
  applyThemeToDocument,
  buildWhatsAppUrl,
  DEFAULT_MESSAGE_TEMPLATES,
  DEFAULT_QUICK_ACTION_IDS,
  DEFAULT_THEME_SETTINGS,
  loadMessageTemplates,
  loadPrintSettings,
  loadQuickActionIds,
  loadThemeSettings,
  QUICK_ACTION_CATALOG,
  renderMessageTemplate,
  saveMessageTemplates,
  savePrintSettings,
  saveQuickActionIds,
  saveThemeSettings,
  type MessageTemplate,
  type PrintAndBehaviorSettings,
  type ThemeSettings,
} from "@/lib/app-prefs";
import { localISODate } from "@/lib/format";

type Tab = "hub" | "quick9" | "messages" | "print" | "theme";

const VARS = ["{name}", "{amount}", "{no}", "{date}", "{balance}", "{company}"];
const ACCENTS = [
  { name: "أزرق ميزان (افتراضي)", hex: "#82b4ff" },
  { name: "أخضر ربحي", hex: "#55d6a0" },
  { name: "كحلي كلاسيكي", hex: "#1e56a8" },
  { name: "عنبر ذهبي", hex: "#f5be62" },
  { name: "أحمر مرجاني", hex: "#ff8585" },
];

export function SettingsHub() {
  const { company, toast } = useApp();
  const [tab, setTab] = useState<Tab>("hub");

  // 9 Quick Buttons
  const [quickIds, setQuickIds] = useState<string[]>(() => loadQuickActionIds());
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");

  // Message Template Studio
  const [templates, setTemplates] = useState<MessageTemplate[]>(() => loadMessageTemplates());
  const [selectedDocType, setSelectedDocType] = useState("sale");
  const [channel, setChannel] = useState<"whatsapp" | "sms">("whatsapp");

  // Print & Behavior Settings
  const [printCfg, setPrintCfg] = useState<PrintAndBehaviorSettings>(() => loadPrintSettings());

  // Theme Settings
  const [theme, setTheme] = useState<ThemeSettings>(() => loadThemeSettings());

  const activeTpl = templates.find((t) => t.docType === selectedDocType) ?? templates[0];
  const activeText = channel === "whatsapp" ? activeTpl.whatsapp : activeTpl.sms;
  const previewText = renderMessageTemplate(activeText, {
    name: "مؤسسة الأمل",
    amount: "125,000.00",
    no: "INV-0042",
    date: localISODate(),
    balance: "45,000.00",
    company: company.name,
  });

  const updateTemplateText = (val: string) => {
    const next = templates.map((t) =>
      t.docType === activeTpl.docType
        ? { ...t, [channel]: val }
        : t,
    );
    setTemplates(next);
  };

  const assignQuickSlot = (slotIdx: number, actionId: string) => {
    const next = [...quickIds];
    next[slotIdx] = actionId;
    setQuickIds(next);
    saveQuickActionIds(next);
    setEditingSlot(null);
    toast("success", `تم تحديث الزر رقم ${slotIdx + 1} في الشاشة الرئيسية`);
  };

  const applyAndSaveTheme = (next: ThemeSettings) => {
    setTheme(next);
    saveThemeSettings(next);
    applyThemeToDocument(next);
  };

  const navCards = [
    { href: "/company", title: "ملف الشركة والبيانات الشخصية", desc: "الاسم، العنوان، العملة الأساسية، الرقم الضريبي، كلمة مرور المدير", icon: <Building size={18} /> },
    { href: "/currencies", title: "العملات وأسعار الصرف", desc: "إدارة العملات والتعديل الحي وإعادة تقييم فروق العملة", icon: <Coins size={18} /> },
    { href: "/branches", title: "الشركات المعزولة والفروع", desc: "إدارة الفروع والتقرير المالي الموحّد المجمّع", icon: <GitBranch size={18} /> },
    { href: "/users", title: "المستخدمون والأدوار المحلية", desc: "دليل مشغلي الجهاز ومصفوفة الصلاحيات", icon: <ShieldCheck size={18} /> },
    { href: "/cloud", title: "المزامنة السحابية (Firebase)", desc: "حساب Google، أدوار RBAC السحابية، وحل التعارضات", icon: <Cloud size={18} /> },
    { href: "/backup", title: "النسخ الاحتياطي والاستعادة", desc: "تصدير واستيراد JSON ببصمة SHA-256 ولقطات الأمان", icon: <DatabaseBackup size={18} /> },
    { href: "/audit", title: "سجل العمليات والتدقيق", desc: "سجل القيود وترحيلات العملة غير القابل للتعديل", icon: <ScrollText size={18} /> },
    { href: "/trash", title: "سلة المحذوفات", desc: "استعادة أو حذف نهائي للمستندات المحذوفة", icon: <Trash2 size={18} /> },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header>
        <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">مركز الإعدادات الشاملة</span></nav>
        <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">الإعدادات واستوديو النماذج والمظهر</h1>
        <p className="text-xs text-muted">تخصيص أزرار الشاشة الرئيسية الـ 9، قوالب رسائل واتساب/SMS، إعدادات الطباعة والفواتير، والمظهر والخطوط.</p>
      </header>

      <div role="tablist" className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-white p-1">
        {([
          ["hub", "لوحة الإعدادات", <SlidersHorizontal key="a" size={14} />],
          ["quick9", "الأزرار الـ 9 (3×3)", <Grid3X3 key="b" size={14} />],
          ["messages", "استوديو الرسائل والواتساب", <MessageSquare key="c" size={14} />],
          ["print", "الطباعة والفواتير والسندات", <Printer key="d" size={14} />],
          ["theme", "المظهر والخطوط", <Palette key="e" size={14} />],
        ] as const).map(([k, l, ic]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold ${tab === k ? "bg-accent text-accent-ink" : "text-navy-800 hover:bg-surface-2"}`}>
            {ic}{l}
          </button>
        ))}
      </div>

      {tab === "hub" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {navCards.map((c) => (
            <Link key={c.href} href={c.href} className="rounded-xl border border-line bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-mid hover:shadow-md">
              <div className="mb-2 inline-grid h-10 w-10 place-items-center rounded-lg bg-navy-50 text-blue-mid">{c.icon}</div>
              <div className="font-bold text-navy-900">{c.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-muted">{c.desc}</div>
            </Link>
          ))}
          <button onClick={() => setTab("quick9")} className="rounded-xl border border-line bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-blue-mid hover:shadow-md">
            <div className="mb-2 inline-grid h-10 w-10 place-items-center rounded-lg bg-blue-soft text-blue-mid"><Grid3X3 size={18} /></div>
            <div className="font-bold text-navy-900">تخصيص أزرار الرئيسية الـ 9</div>
            <div className="mt-1 text-xs text-muted">اختر وظيفة كل زر في شبكة 3×3</div>
          </button>
          <button onClick={() => setTab("messages")} className="rounded-xl border border-line bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-blue-mid hover:shadow-md">
            <div className="mb-2 inline-grid h-10 w-10 place-items-center rounded-lg bg-ok-soft text-ok"><MessageSquare size={18} /></div>
            <div className="font-bold text-navy-900">استوديو رسائل واتساب وSMS</div>
            <div className="mt-1 text-xs text-muted">12 نوع مستند مع متغيرات تلقائية ومعاينة حية</div>
          </button>
          <button onClick={() => setTab("print")} className="rounded-xl border border-line bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-blue-mid hover:shadow-md">
            <div className="mb-2 inline-grid h-10 w-10 place-items-center rounded-lg bg-warn-soft text-warn"><Printer size={18} /></div>
            <div className="font-bold text-navy-900">الطباعة وسلوك الفواتير</div>
            <div className="mt-1 text-xs text-muted">A4 / 80mm / 58mm، التوقيعات، وقاعدة البيع بالتكلفة</div>
          </button>
          <button onClick={() => setTab("theme")} className="rounded-xl border border-line bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-blue-mid hover:shadow-md">
            <div className="mb-2 inline-grid h-10 w-10 place-items-center rounded-lg bg-navy-50 text-navy-800"><Palette size={18} /></div>
            <div className="font-bold text-navy-900">المظهر والخطوط والألوان</div>
            <div className="mt-1 text-xs text-muted">فاتح/داكن، الخط، لون الهوية، وكثافة العرض</div>
          </button>
        </div>
      )}

      {tab === "quick9" && (
        <Panel
          title="تخصيص أزرار الشاشة الرئيسية الـ 9 (3×3)"
          icon={<Grid3X3 size={16} className="text-blue-mid" />}
          actions={
            <Btn size="sm" variant="ghost" onClick={() => {
              setQuickIds(DEFAULT_QUICK_ACTION_IDS);
              saveQuickActionIds(DEFAULT_QUICK_ACTION_IDS);
              toast("info", "تمت إعادة ضبط الأزرار للافتراضي");
            }}><RotateCcw size={13} /> افتراضي</Btn>
          }
          bodyClass="p-4 space-y-4"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {quickIds.map((id, idx) => {
              const def = QUICK_ACTION_CATALOG.find((a) => a.id === id) ?? QUICK_ACTION_CATALOG[0];
              return (
                <button
                  key={idx}
                  onClick={() => { setEditingSlot(idx); setPickerSearch(""); }}
                  className={`flex items-center justify-between rounded-lg border p-3 text-start ${editingSlot === idx ? "border-accent bg-navy-50" : "border-line bg-white hover:bg-surface-2"}`}
                >
                  <div>
                    <div className="text-[11px] font-bold text-muted">الخانة #{idx + 1}</div>
                    <div className="font-bold text-navy-900">{def.label}</div>
                  </div>
                  <Badge tone="blue">{def.category}</Badge>
                </button>
              );
            })}
          </div>

          {editingSlot !== null && (
            <div className="rounded-lg border border-accent/30 bg-blue-soft p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-blue-mid">اختر وظيفة الخانة #{editingSlot + 1}:</span>
                <input value={pickerSearch} onChange={(e) => setPickerSearch(e.target.value)} className={`${inputCls} max-w-xs bg-white`} placeholder="بحث في الوظائف…" />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {QUICK_ACTION_CATALOG.filter((a) => !pickerSearch.trim() || a.label.includes(pickerSearch.trim())).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => assignQuickSlot(editingSlot, a.id)}
                    className="rounded-md border border-line bg-white px-3 py-2 text-start text-xs font-bold text-navy-900 hover:border-accent"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Panel>
      )}

      {tab === "messages" && (
        <Panel title="استوديو نماذج الرسائل والواتساب (12 نوع مستند)" icon={<MessageSquare size={16} className="text-ok" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="نوع المستند">
              <select value={selectedDocType} onChange={(e) => setSelectedDocType(e.target.value)} className={inputCls}>
                {templates.map((t) => <option key={t.docType} value={t.docType}>{t.title}</option>)}
              </select>
            </Field>
            <Field label="قناة الرسالة">
              <div className="flex gap-1.5">
                <Btn size="sm" variant={channel === "whatsapp" ? "primary" : "ghost"} onClick={() => setChannel("whatsapp")}>واتساب</Btn>
                <Btn size="sm" variant={channel === "sms" ? "primary" : "ghost"} onClick={() => setChannel("sms")}>SMS</Btn>
              </div>
            </Field>
            <Field label="رمز الدولة للواتساب">
              <input dir="ltr" value={printCfg.whatsappCountryCode} onChange={(e) => {
                const next = { ...printCfg, whatsappCountryCode: e.target.value.replace(/[^\d]/g, "") };
                setPrintCfg(next);
                savePrintSettings(next);
              }} className={inputCls} />
            </Field>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {VARS.map((v) => (
              <button key={v} onClick={() => updateTemplateText(`${activeText} ${v}`)} className="rounded border border-line bg-slate-50 px-2 py-1 text-xs font-bold text-blue-mid hover:bg-blue-soft" dir="ltr">
                + {v}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Field label="محرر صيغة الرسالة">
              <textarea rows={6} value={activeText} onChange={(e) => updateTemplateText(e.target.value)} className={`${inputCls} h-auto py-2 leading-relaxed`} />
            </Field>
            <div className="rounded-lg border border-ok-border bg-ok-soft p-3">
              <div className="mb-1.5 text-xs font-bold text-ok">المعاينة المباشرة</div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink">{previewText}</pre>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" onClick={() => { saveMessageTemplates(templates); toast("success", "تم حفظ قوالب الرسائل"); }}>حفظ النماذج</Btn>
            <Btn onClick={() => window.open(buildWhatsAppUrl("", previewText, printCfg.whatsappCountryCode), "_blank", "noopener,noreferrer")}>
              <Send size={14} className="text-ok" /> تجربة عبر واتساب
            </Btn>
            <Btn variant="ghost" onClick={() => { setTemplates(DEFAULT_MESSAGE_TEMPLATES); saveMessageTemplates(DEFAULT_MESSAGE_TEMPLATES); toast("info", "تمت استعادة النماذج الافتراضية"); }}>استعادة الافتراضي</Btn>
          </div>
        </Panel>
      )}

      {tab === "print" && (
        <Panel title="إعدادات الطباعة والفواتير والسندات" icon={<Printer size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="مقاس الورق الافتراضي">
              <select value={printCfg.paperSize} onChange={(e) => setPrintCfg({ ...printCfg, paperSize: e.target.value as PrintAndBehaviorSettings["paperSize"] })} className={inputCls}>
                <option value="A4">A4 قياسي</option>
                <option value="80mm">حراري 80mm</option>
                <option value="58mm">حراري 58mm</option>
              </select>
            </Field>
            <Field label="قاعدة البيع بأقل من التكلفة">
              <select value={printCfg.belowCostRule} onChange={(e) => setPrintCfg({ ...printCfg, belowCostRule: e.target.value as PrintAndBehaviorSettings["belowCostRule"] })} className={inputCls}>
                <option value="block">منع تام</option>
                <option value="warn">تنبيه فقط</option>
                <option value="none">لا شيء</option>
              </select>
            </Field>
            <Field label="الخانات العشرية">
              <select value={String(printCfg.decimals)} onChange={(e) => setPrintCfg({ ...printCfg, decimals: Number(e.target.value) as 0 | 2 | 3 })} className={inputCls}>
                <option value="0">0 (بدون كسور)</option>
                <option value="2">2 (0.00)</option>
                <option value="3">3 (0.000)</option>
              </select>
            </Field>
            <Field label="لون الترويسة">
              <input type="color" value={printCfg.headerColor} onChange={(e) => setPrintCfg({ ...printCfg, headerColor: e.target.value })} className="h-10 w-full cursor-pointer rounded border border-line bg-white px-1" />
            </Field>
            <Field label="توقيع اليمين"><input value={printCfg.voucherSignRight} onChange={(e) => setPrintCfg({ ...printCfg, voucherSignRight: e.target.value })} className={inputCls} /></Field>
            <Field label="توقيع اليسار"><input value={printCfg.voucherSignLeft} onChange={(e) => setPrintCfg({ ...printCfg, voucherSignLeft: e.target.value })} className={inputCls} /></Field>
            <Field label="ملاحظة أسفل الفاتورة" className="sm:col-span-2"><input value={printCfg.invoiceFooter} onChange={(e) => setPrintCfg({ ...printCfg, invoiceFooter: e.target.value })} className={inputCls} /></Field>
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-bold">
            <label className="flex items-center gap-2"><input type="checkbox" checked={printCfg.showLogo} onChange={(e) => setPrintCfg({ ...printCfg, showLogo: e.target.checked })} /> إظهار الشعار</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={printCfg.showStamp} onChange={(e) => setPrintCfg({ ...printCfg, showStamp: e.target.checked })} /> إظهار الختم</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={printCfg.showSignature} onChange={(e) => setPrintCfg({ ...printCfg, showSignature: e.target.checked })} /> إظهار التوقيع</label>
          </div>
          <Btn variant="primary" onClick={() => { savePrintSettings(printCfg); toast("success", "تم حفظ إعدادات الطباعة والسندات"); }}>حفظ الإعدادات</Btn>
        </Panel>
      )}

      {tab === "theme" && (
        <Panel title="مظهر التطبيق والخطوط والألوان" icon={<Palette size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="نمط الإضاءة">
              <div className="flex gap-2">
                <Btn size="sm" variant={theme.mode === "dark" ? "primary" : "ghost"} onClick={() => { applyAndSaveTheme({ ...theme, mode: "dark" }); window.dispatchEvent(new Event("mizan-theme-changed")); }}>داكن (افتراضي)</Btn>
                <Btn size="sm" variant={theme.mode === "light" ? "primary" : "ghost"} onClick={() => { applyAndSaveTheme({ ...theme, mode: "light" }); window.dispatchEvent(new Event("mizan-theme-changed")); }}>فاتح</Btn>
              </div>
            </Field>
            <Field label="نوع الخط">
              <select value={theme.font} onChange={(e) => applyAndSaveTheme({ ...theme, font: e.target.value as ThemeSettings["font"] })} className={inputCls}>
                <option value="Cairo">Cairo (الافتراضي)</option>
                <option value="Tajawal">Tajawal</option>
                <option value="Segoe UI">Segoe UI</option>
                <option value="system-ui">خط النظام</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 self-end rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-ink">
              <input type="checkbox" checked={theme.compact} onChange={(e) => applyAndSaveTheme({ ...theme, compact: e.target.checked })} />
              تثبيت حجم واجهة مدمج (Compact)
            </label>
          </div>

          <div>
            <div className="mb-2 text-xs font-bold text-ink">لون الهوية الأساسي</div>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => (
                <button key={a.hex} onClick={() => applyAndSaveTheme({ ...theme, accent: a.hex })}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${theme.accent === a.hex ? "border-accent bg-blue-soft text-accent" : "border-line bg-surface-2 text-ink hover:bg-surface-3"}`}>
                  <span className="h-4 w-4 rounded-full border border-[#ffffff]/25" style={{ backgroundColor: a.hex }} />
                  {a.name}
                </button>
              ))}
            </div>
          </div>

          <Btn variant="ghost" size="sm" onClick={() => { applyAndSaveTheme(DEFAULT_THEME_SETTINGS); window.dispatchEvent(new Event("mizan-theme-changed")); toast("info", "تمت استعادة المظهر الافتراضي"); }}>
            <RotateCcw size={13} /> استعادة المظهر الافتراضي
          </Btn>
        </Panel>
      )}
    </div>
  );
}
