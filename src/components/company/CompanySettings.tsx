"use client";

import { useEffect, useState } from "react";
import { Building2, Save, ShieldCheck, LockKeyhole, ArrowRightLeft, AlertTriangle } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { CompanyProfile } from "@/lib/demo-data";
import type { CurCode } from "@/lib/format";
import { configureManagerPassword, managerPasswordConfigured } from "@/lib/manager-auth";
import { VAT_PRESETS } from "@/lib/tax-utils";

const currencyName: Record<CurCode, string> = { YER: "ريال يمني", SAR: "ريال سعودي", USD: "دولار أمريكي" };

export function CompanySettings() {
  const { company, updateCompany, toast, storageReady, storageError, previewCurrencyMigration, migrateBaseCurrency } = useApp();
  const [form, setForm] = useState<CompanyProfile>(company);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordReady, setPasswordReady] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [target, setTarget] = useState<CurCode>("SAR");
  const [preview, setPreview] = useState<ReturnType<typeof previewCurrencyMigration> | null>(null);
  const [approvalPassword, setApprovalPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const field = (key: keyof CompanyProfile, value: string) => setForm(s => ({ ...s, [key]: value }));

  useEffect(() => { void managerPasswordConfigured().then(setPasswordReady).catch(() => setPasswordReady(false)); }, []);

  const save = () => {
    const result = updateCompany(form);
    if (!result.ok) { toast("error", "تعذر حفظ ملف الشركة", result.error); return; }
    toast("success", "تم حفظ ملف الشركة", "حُفظت البيانات محلياً على هذا الجهاز.");
  };
  const setupManagerPassword = async () => {
    setSavingPassword(true);
    try {
      await configureManagerPassword(password, confirmation);
      setPassword(""); setConfirmation(""); setPasswordReady(true);
      toast("success", "تم إعداد كلمة مرور المدير", "حُفظت بصمة مشتقة محلياً باستخدام PBKDF2-SHA256.");
    } catch (error) {
      toast("error", "تعذر إعداد حماية المدير", error instanceof Error ? error.message : "حدث خطأ غير متوقع.");
    } finally { setSavingPassword(false); }
  };
  const createPreview = () => {
    const result = previewCurrencyMigration(target);
    setPreview(result); setConfirmed(false); setApprovalPassword("");
    if (!result.ok) toast("error", "تعذرت معاينة الترحيل", result.error);
  };
  const approveMigration = async () => {
    if (!confirmed || !preview?.ok) return;
    setMigrating(true);
    try {
      const result = await migrateBaseCurrency(target, approvalPassword, preview.fingerprint);
      if (!result.ok) { toast("error", "لم يتم ترحيل العملة", result.error ?? "رفض النظام العملية."); return; }
      setForm(current => ({ ...current, baseCurrency: target }));
      setPreview(null); setApprovalPassword(""); setConfirmed(false);
      toast("success", "اكتمل ترحيل العملة", `تم اعتماد ${currencyName[target]} وحفظ النسخة السابقة وسجل التدقيق ذرياً.`);
    } finally { setMigrating(false); }
  };

  return <div className="mx-auto max-w-4xl space-y-5">
    <div><div className="mb-1 text-xs text-muted">الإدارة والنظام / ملف الشركة</div><h1 className="text-2xl font-extrabold text-navy-900">ملف الشركة</h1><p className="mt-1 text-sm text-muted">البيانات الأساسية والسنة المالية والعملة المعتمدة.</p></div>
    <div className="rounded-xl border border-line bg-white p-5">
      <div className="mb-5 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-lg bg-blue-soft text-blue-mid"><Building2 size={22}/></div><div><h2 className="font-extrabold text-navy-900">البيانات العامة</h2><p className="text-xs text-muted">يمكن تعديلها لاحقاً دون حذف القيود المسجلة.</p></div></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">اسم الشركة *<input value={form.name} onChange={e=>field("name",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold">النشاط التجاري *<input value={form.activity} onChange={e=>field("activity",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold">رقم الهاتف<input value={form.phone} onChange={e=>field("phone",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr"/></label>
        <label className="text-sm font-semibold">الفرع<input value={form.branch} onChange={e=>field("branch",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold sm:col-span-2">العنوان<input value={form.address} onChange={e=>field("address",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold">العملة الأساسية<select value={form.baseCurrency} disabled className="mt-1 h-10 w-full rounded-md border border-line bg-slate-50 px-3 text-slate-600"><option value="YER">ريال يمني (YER)</option><option value="SAR">ريال سعودي (SAR)</option><option value="USD">دولار أمريكي (USD)</option></select><span className="mt-1 block text-xs font-normal text-amber-700">لا يتغير الأساس من هذا الحقل؛ استخدم المعاينة والاعتماد المحمي أدناه.</span></label>
        <label className="text-sm font-semibold">بداية السنة المالية<input type="date" value={form.fiscalYearStart} onChange={e=>field("fiscalYearStart",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold">اسم المستخدم<input value={form.user} onChange={e=>field("user",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold">المسمى الوظيفي<input value={form.role} onChange={e=>field("role",e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3"/></label>
        <label className="text-sm font-semibold">نسبة ضريبة القيمة المضافة الافتراضية (%)<input type="number" min={0} max={100} step="0.5" value={form.defaultTaxRate ?? 0} onChange={e=>setForm(s=>({...s,defaultTaxRate:Math.max(0,Math.min(100,Number(e.target.value)||0))}))} className="mt-1 h-10 w-full rounded-md border border-line px-3 num" dir="ltr"/><span className="mt-1 flex flex-wrap gap-1.5">{VAT_PRESETS.map(p=>(<button key={p.id} type="button" onClick={()=>setForm(s=>({...s,defaultTaxRate:p.rate}))} className={`rounded border px-2 py-0.5 text-[11px] font-bold ${(form.defaultTaxRate ?? 0) === p.rate ? "border-navy-800 bg-navy-800 text-white" : "border-line bg-paper text-navy-800 hover:bg-navy-50"}`}>{p.label}</button>))}</span></label>
        <label className="text-sm font-semibold">الرقم الضريبي للمنشأة (اختياري)<input value={form.taxNumber ?? ""} onChange={e=>setForm(s=>({...s,taxNumber:e.target.value}))} placeholder="مثال: 300000000000003" className="mt-1 h-10 w-full rounded-md border border-line px-3 num" dir="ltr"/><span className="mt-1 block text-xs font-normal text-muted">يُستخدم في توليد رمز QR المتوافق مع TLV / ZATCA وتقرير الإقرار الضريبي.</span></label>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="text-xs text-muted">{storageError ? "يوجد خطأ في التخزين المحلي؛ راجع التنبيه أعلى التطبيق." : storageReady ? "التخزين المحلي جاهز." : "جارٍ تجهيز التخزين المحلي..."}</p><button onClick={save} disabled={!storageReady || !!storageError} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-800 px-4 text-sm font-bold text-white disabled:opacity-50"><Save size={16}/> حفظ بيانات الشركة</button></div>
    </div>
    <section className="rounded-xl border border-line bg-white p-5">
      <div className="mb-4 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><ShieldCheck size={22}/></div><div><h2 className="font-extrabold text-navy-900">حماية اعتماد المدير</h2><p className="text-xs text-muted">كلمة مرور محلية مستقلة لاعتماد ترحيل العملة.</p></div></div>
      {passwordReady ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">تم إعداد كلمة مرور المدير على هذا الجهاز. سيُطلب إدخالها مجدداً عند اعتماد الترحيل.</div> : <div className="space-y-3">
        <p className="text-xs leading-6 text-muted">أنشئ كلمة مرور لا تقل عن 10 أحرف. تُخزّن بصمة مشتقة بخوارزمية PBKDF2-SHA256 مع ملح عشوائي، ولا تُخزّن كلمة المرور نفسها. لا يمكن إعادة ضبطها من هذه الشاشة بعد إعدادها.</p>
        <label className="block text-sm font-semibold">كلمة مرور المدير<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr"/></label>
        <label className="block text-sm font-semibold">تأكيد كلمة المرور<input type="password" autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr"/></label>
        <button onClick={setupManagerPassword} disabled={!storageReady || savingPassword || password.length < 10 || password !== confirmation} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-800 px-4 text-sm font-bold text-white disabled:opacity-50"><LockKeyhole size={16}/>{savingPassword ? "جارٍ الإعداد..." : "إعداد كلمة مرور المدير"}</button>
      </div>}
      <p className="mt-4 border-t border-line pt-3 text-xs leading-6 text-amber-800">تنبيه أمني: هذه حماية محلية على الجهاز وليست مصادقة خادمية، ولا تحمي من شخص يملك وصولاً تقنياً كاملاً إلى ملفات المتصفح أو أدوات المطور.</p>
    </section>
    <section className="rounded-xl border border-line bg-white p-5">
      <div className="mb-4 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-lg bg-blue-soft text-blue-mid"><ArrowRightLeft size={21}/></div><div><h2 className="font-extrabold text-navy-900">ترحيل العملة الأساسية</h2><p className="text-xs text-muted">معاينة منفصلة ثم اعتماد بكلمة مرور المدير، مع نسخة احتياطية وسجل تدقيق.</p></div></div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="text-sm font-semibold">العملة المستهدفة<select value={target} onChange={e=>{setTarget(e.target.value as CurCode);setPreview(null);setConfirmed(false);}} className="mt-1 h-10 w-full rounded-md border border-line px-3"><option value="YER">ريال يمني (YER)</option><option value="SAR">ريال سعودي (SAR)</option><option value="USD">دولار أمريكي (USD)</option></select></label>
        <button onClick={createPreview} disabled={!storageReady || !!storageError || target === company.baseCurrency || migrating} className="h-10 rounded-lg bg-navy-800 px-4 text-sm font-bold text-white disabled:opacity-50">إنشاء معاينة الترحيل</button>
      </div>
      {preview && !preview.ok && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{preview.error}</p>}
      {preview?.ok && <div className="mt-4 space-y-4 rounded-lg border border-blue-200 bg-blue-50/40 p-4">
        <div><h3 className="font-extrabold text-navy-900">مراجعة ما قبل الاعتماد</h3><p className="mt-1 text-sm text-muted">الأساس الفعلي: {currencyName[preview.preview.audit.from]} ← الهدف: {currencyName[target]}.</p></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">سعر التحويل</p><p className="mt-1 font-bold" dir="ltr">{preview.preview.audit.approvedRate}</p></div>
          <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">عامل التحويل</p><p className="mt-1 font-bold" dir="ltr">{preview.preview.audit.factor}</p></div>
          <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">القيود</p><p className="mt-1 font-bold">{preview.preview.audit.entriesCount}</p></div>
          <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">الأصناف / الأطراف</p><p className="mt-1 font-bold">{preview.preview.audit.itemsCount} / {preview.preview.audit.partiesCount}</p></div>
        </div>
        {preview.preview.items[0] && <p className="text-sm">مثال الصنف «{preview.preview.items[0].name}»: التكلفة بعد التحويل <b>{preview.preview.items[0].cost.toLocaleString("en-US")}</b>، والسعر <b>{preview.preview.items[0].price.toLocaleString("en-US")}</b>.</p>}
        {preview.preview.entries[0] && <p className="text-sm">مثال القيد «{preview.preview.entries[0].no}»: سعره التاريخي محفوظ، وسعر الأساس الجديد <b>{preview.preview.entries[0].baseRate?.toLocaleString("en-US")}</b>.</p>}
        <p className="text-xs leading-6 text-muted">مبالغ سطور القيود والمستندات بعملاتها الأصلية لا تتغير. الذي يتحول هو القيم المقومة بأساس الدفاتر: أسعار الأساس، الأصناف، حدود الائتمان وأسعار الصرف.</p>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={16} className="mr-1 inline"/> لا يمكن التراجع بمجرد تغيير العملة مرة أخرى؛ أي عودة لاحقة تتطلب ترحيلاً جديداً بسعر معتمد جديد. ستُحفظ النسخة السابقة في النسخ الاحتياطية.</div>
        {!passwordReady ? <p className="text-sm font-semibold text-rose-700">لا يمكن الاعتماد قبل إعداد كلمة مرور المدير أعلاه.</p> : <div className="space-y-3 border-t border-blue-200 pt-3">
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1"/> أؤكد أنني راجعت سعر التحويل والنتائج وأوافق على ترحيل قاعدة البيانات بالكامل إلى {currencyName[target]}.</label>
          <label className="block text-sm font-semibold">أعد إدخال كلمة مرور المدير<input type="password" autoComplete="current-password" value={approvalPassword} onChange={e=>setApprovalPassword(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr"/></label>
          <button onClick={approveMigration} disabled={!confirmed || approvalPassword.length < 10 || migrating} className="h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">{migrating ? "جارٍ حفظ الترحيل ذرياً..." : "اعتماد الترحيل وحفظ النسخة الاحتياطية"}</button>
        </div>}
      </div>}
    </section>
    <div className="rounded-lg bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid">تُحفظ البيانات محلياً على الجهاز، ولا يلزم اتصال بالإنترنت أو تسجيل دخول سحابي.</div>
  </div>;
}
