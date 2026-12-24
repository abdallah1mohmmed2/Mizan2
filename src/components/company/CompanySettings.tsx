"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { AlertTriangle, ArrowRightLeft, Building2, History, Image as ImageIcon, LockKeyhole, Printer, Save, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { CompanyProfile } from "@/lib/demo-data";
import { fmtDate, type CurCode } from "@/lib/format";
import { readCurrencyMigrationAudit, type StoredMigrationAudit } from "@/lib/local-store";
import { configureManagerPassword, managerPasswordConfigured, rotateManagerPassword } from "@/lib/manager-auth";
import { ROLE_LABEL } from "@/lib/batch3-erp";
import { VAT_PRESETS } from "@/lib/tax-utils";
import { Badge } from "@/components/ui/ui";

const currencyName: Record<CurCode, string> = { YER: "ريال يمني", SAR: "ريال سعودي", USD: "دولار أمريكي" };
const MAX_IMAGE_BYTES = 350 * 1024;

export function CompanySettings() {
  const { company, localUsers, updateCompany, toast, storageReady, storageError, previewCurrencyMigration, migrateBaseCurrency } = useApp();
  const [form, setForm] = useState<CompanyProfile>(company);

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordReady, setPasswordReady] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPwConfirm, setNewPwConfirm] = useState("");
  const [rotatingPw, setRotatingPw] = useState(false);

  const [target, setTarget] = useState<CurCode>("SAR");
  const [customRate, setCustomRate] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof previewCurrencyMigration> | null>(null);
  const [approvalPassword, setApprovalPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [migrating, setMigrating] = useState(false);

  const [migrationAudit, setMigrationAudit] = useState<StoredMigrationAudit[]>([]);

  const field = (key: keyof CompanyProfile, value: string) => setForm((s) => ({ ...s, [key]: value }));

  useEffect(() => {
    void managerPasswordConfigured().then(setPasswordReady).catch(() => setPasswordReady(false));
    void readCurrencyMigrationAudit().then((rows) => setMigrationAudit([...rows].reverse())).catch(() => setMigrationAudit([]));
  }, []);

  const handleImageUpload = (key: "logoDataUrl" | "stampDataUrl") => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("error", "ملف غير مدعوم", "يرجى اختيار صورة (PNG / JPG / WebP / SVG).");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast("error", "حجم الصورة كبير", "الحد الأقصى 350 كيلوبايت للحفاظ على سرعة التخزين المحلي والطباعة.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (dataUrl) setForm((s) => ({ ...s, [key]: dataUrl }));
    };
    reader.readAsDataURL(file);
  };

  const handleSelectOperator = (userId: string) => {
    if (!userId) return;
    const found = localUsers.find((u) => u.id === userId);
    if (!found) return;
    setForm((s) => ({ ...s, user: found.displayName, role: ROLE_LABEL[found.role] }));
  };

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

  const handleRotatePassword = async () => {
    setRotatingPw(true);
    try {
      await rotateManagerPassword(curPw, newPw, newPwConfirm);
      setCurPw(""); setNewPw(""); setNewPwConfirm("");
      toast("success", "تم تحديث كلمة مرور المدير", "اعتُمدت كلمة المرور الجديدة بنجاح.");
    } catch (error) {
      toast("error", "تعذر تغيير كلمة المرور", error instanceof Error ? error.message : "حدث خطأ غير متوقع.");
    } finally { setRotatingPw(false); }
  };

  const parsedCustomRate = (() => {
    const trimmed = customRate.trim();
    if (!trimmed) return undefined;
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : NaN;
  })();

  const createPreview = () => {
    if (Number.isNaN(parsedCustomRate)) {
      toast("error", "سعر الصرف غير صالح", "أدخل رقماً موجباً أو اترك الحقل فارغاً لاستخدام السعر الحالي.");
      return;
    }
    const result = previewCurrencyMigration(target, parsedCustomRate);
    setPreview(result); setConfirmed(false); setApprovalPassword("");
    if (!result.ok) toast("error", "تعذرت معاينة الترحيل", result.error);
  };

  const approveMigration = async () => {
    if (!confirmed || !preview?.ok) return;
    setMigrating(true);
    try {
      const result = await migrateBaseCurrency(target, approvalPassword, preview.fingerprint, parsedCustomRate);
      if (!result.ok) { toast("error", "لم يتم ترحيل العملة", result.error ?? "رفض النظام العملية."); return; }
      setForm((current) => ({ ...current, baseCurrency: target }));
      setPreview(null); setApprovalPassword(""); setConfirmed(false); setCustomRate("");
      const updatedAudit = await readCurrencyMigrationAudit().catch(() => []);
      setMigrationAudit([...updatedAudit].reverse());
      toast("success", "اكتمل ترحيل العملة", `تم اعتماد ${currencyName[target]} وحفظ النسخة السابقة وسجل التدقيق ذرياً.`);
    } finally { setMigrating(false); }
  };

  const activeUsers = localUsers.filter((u) => u.active);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="print-only rounded-xl border-2 border-accent p-5">
        <div className="flex items-center justify-between gap-4 border-b border-line pb-3">
          <div>
            <h2 className="text-xl font-extrabold text-navy-900">{form.name}</h2>
            <p className="text-xs text-muted">{form.activity} • {form.branch}</p>
            <p className="text-xs text-muted">{form.address} {form.phone ? `• ${form.phone}` : ""}</p>
          </div>
          {form.logoDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.logoDataUrl} alt="شعار الشركة" className="h-16 w-auto object-contain" />
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div>العملة الأساسية: <b>{currencyName[form.baseCurrency]} ({form.baseCurrency})</b></div>
          <div>بداية السنة المالية: <b className="num">{form.fiscalYearStart}</b></div>
          <div>الرقم الضريبي: <b className="num">{form.taxNumber || "—"}</b></div>
          <div>ضريبة القيمة المضافة: <b className="num">{form.defaultTaxRate ?? 0}%</b></div>
          <div>المشغل النشط: <b>{form.user} ({form.role})</b></div>
        </div>
        {form.invoiceFooter && <div className="mt-3 border-t border-line pt-2 text-xs text-muted">{form.invoiceFooter}</div>}
        {form.stampDataUrl && (
          <div className="mt-3 flex justify-end">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={form.stampDataUrl} alt="الختم" className="h-16 w-auto object-contain" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="no-print mb-1 text-xs text-muted">الإدارة والنظام / ملف الشركة</div>
          <h1 className="text-2xl font-extrabold text-navy-900">ملف الشركة</h1>
          <p className="mt-1 text-sm text-muted">البيانات الأساسية والشعار والختم والضريبة وترحيل العملة المحمي.</p>
        </div>
        <button type="button" onClick={() => window.print()} className="no-print inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2">
          <Printer size={14} /> طباعة بطاقة الشركة
        </button>
      </div>

      <div className="rounded-xl border border-line bg-white p-5">
        <div className="mb-5 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-blue-soft text-blue-mid"><Building2 size={22} /></div>
          <div><h2 className="font-extrabold text-navy-900">البيانات العامة والهوية البصرية</h2><p className="text-xs text-muted">يمكن تعديلها لاحقاً دون حذف القيود المسجلة.</p></div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">اسم الشركة *<input value={form.name} onChange={(e) => field("name", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
          <label className="text-sm font-semibold">النشاط التجاري *<input value={form.activity} onChange={(e) => field("activity", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
          <label className="text-sm font-semibold">رقم الهاتف<input value={form.phone} onChange={(e) => field("phone", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" /></label>
          <label className="text-sm font-semibold">الفرع<input value={form.branch} onChange={(e) => field("branch", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
          <label className="text-sm font-semibold sm:col-span-2">العنوان<input value={form.address} onChange={(e) => field("address", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
          <label className="text-sm font-semibold">العملة الأساسية
            <select value={form.baseCurrency} disabled className="mt-1 h-10 w-full rounded-md border border-line bg-slate-50 px-3 text-slate-600">
              <option value="YER">ريال يمني (YER)</option>
              <option value="SAR">ريال سعودي (SAR)</option>
              <option value="USD">دولار أمريكي (USD)</option>
            </select>
            <span className="mt-1 block text-xs font-normal text-warn">لا يتغير الأساس من هذا الحقل؛ استخدم المعاينة والاعتماد المحمي أدناه.</span>
          </label>
          <label className="text-sm font-semibold">بداية السنة المالية<input type="date" value={form.fiscalYearStart} onChange={(e) => field("fiscalYearStart", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>

          {activeUsers.length > 0 && (
            <label className="text-sm font-semibold sm:col-span-2">اختيار المشغل النشط من سجل المستخدمين
              <select
                value={activeUsers.find((u) => u.displayName === form.user && ROLE_LABEL[u.role] === form.role)?.id ?? ""}
                onChange={(e) => handleSelectOperator(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-line px-3"
              >
                <option value="">— إدخال يدوي أو اختيار من القائمة —</option>
                {activeUsers.map((u) => <option key={u.id} value={u.id}>{u.displayName} ({ROLE_LABEL[u.role]})</option>)}
              </select>
            </label>
          )}
          <label className="text-sm font-semibold">اسم المستخدم<input value={form.user} onChange={(e) => field("user", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>
          <label className="text-sm font-semibold">المسمى الوظيفي<input value={form.role} onChange={(e) => field("role", e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" /></label>

          <label className="text-sm font-semibold">نسبة ضريبة القيمة المضافة الافتراضية (%)
            <input type="number" min={0} max={100} step="0.5" value={form.defaultTaxRate ?? 0} onChange={(e) => setForm((s) => ({ ...s, defaultTaxRate: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))} className="num mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" />
            <span className="mt-1 flex flex-wrap gap-1.5">
              {VAT_PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => setForm((s) => ({ ...s, defaultTaxRate: p.rate }))} className={`rounded border px-2 py-0.5 text-[11px] font-bold ${(form.defaultTaxRate ?? 0) === p.rate ? "border-accent bg-accent text-accent-ink" : "border-line bg-paper text-navy-800 hover:bg-surface-2"}`}>{p.label}</button>
              ))}
            </span>
          </label>
          <label className="text-sm font-semibold">الرقم الضريبي للمنشأة (اختياري)
            <input value={form.taxNumber ?? ""} onChange={(e) => setForm((s) => ({ ...s, taxNumber: e.target.value }))} placeholder="مثال: 300000000000003" className="num mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" />
            <span className="mt-1 block text-xs font-normal text-muted">يُستخدم في توليد رمز QR المتوافق مع TLV / ZATCA وتقرير الإقرار الضريبي.</span>
          </label>

          <div className="space-y-2 rounded-lg border border-dashed border-line bg-paper p-3">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span className="flex items-center gap-1.5"><ImageIcon size={15} className="text-blue-mid" /> شعار الشركة</span>
              {form.logoDataUrl && (
                <button type="button" onClick={() => setForm((s) => ({ ...s, logoDataUrl: undefined }))} className="inline-flex items-center gap-1 text-xs font-bold text-bad hover:underline">
                  <Trash2 size={12} /> إزالة
                </button>
              )}
            </div>
            {form.logoDataUrl ? (
              <div className="flex h-20 items-center justify-center rounded-md border border-line bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.logoDataUrl} alt="معاينة الشعار" className="max-h-16 w-auto object-contain" />
              </div>
            ) : (
              <div className="flex h-20 items-center justify-center rounded-md border border-line bg-white text-xs text-muted">لا يوجد شعار مرفوع</div>
            )}
            <label className="no-print inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2">
              <Upload size={13} /> رفع شعار (≤ 350KB)
              <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload("logoDataUrl")} />
            </label>
          </div>

          <div className="space-y-2 rounded-lg border border-dashed border-line bg-paper p-3">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span className="flex items-center gap-1.5"><ImageIcon size={15} className="text-blue-mid" /> الختم / التوقيع</span>
              {form.stampDataUrl && (
                <button type="button" onClick={() => setForm((s) => ({ ...s, stampDataUrl: undefined }))} className="inline-flex items-center gap-1 text-xs font-bold text-bad hover:underline">
                  <Trash2 size={12} /> إزالة
                </button>
              )}
            </div>
            {form.stampDataUrl ? (
              <div className="flex h-20 items-center justify-center rounded-md border border-line bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.stampDataUrl} alt="معاينة الختم" className="max-h-16 w-auto object-contain" />
              </div>
            ) : (
              <div className="flex h-20 items-center justify-center rounded-md border border-line bg-white text-xs text-muted">لا يوجد ختم مرفوع</div>
            )}
            <label className="no-print inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-white px-3 text-xs font-bold text-navy-800 hover:bg-surface-2">
              <Upload size={13} /> رفع ختم (≤ 350KB)
              <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload("stampDataUrl")} />
            </label>
          </div>

          <label className="text-sm font-semibold sm:col-span-2">تذييل الفواتير والمطبوعات
            <textarea rows={2} value={form.invoiceFooter ?? ""} onChange={(e) => setForm((s) => ({ ...s, invoiceFooter: e.target.value }))} placeholder="مثال: البضاعة المباعة لا ترد ولا تستبدل بعد 7 أيام — شكراً لتعاملكم معنا." className="mt-1 w-full rounded-md border border-line p-3 text-sm font-normal" />
          </label>
        </div>

        <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-muted">{storageError ? "يوجد خطأ في التخزين المحلي؛ راجع التنبيه أعلى التطبيق." : storageReady ? "التخزين المحلي جاهز." : "جارٍ تجهيز التخزين المحلي..."}</p>
          <button onClick={save} disabled={!storageReady || !!storageError} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-accent-ink disabled:opacity-50"><Save size={16} /> حفظ بيانات الشركة</button>
        </div>
      </div>

      <section className="no-print rounded-xl border border-line bg-white p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-ok-soft text-ok"><ShieldCheck size={22} /></div>
          <div><h2 className="font-extrabold text-navy-900">حماية اعتماد المدير</h2><p className="text-xs text-muted">كلمة مرور محلية مستقلة لاعتماد ترحيل العملة.</p></div>
        </div>
        {passwordReady ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-ok-border bg-ok-soft p-3 text-sm text-ok">
              تم إعداد كلمة مرور المدير على هذا الجهاز. سيُطلب إدخالها عند اعتماد الترحيل أو عند تغييرها أدناه.
            </div>
            <div className="space-y-3 rounded-lg border border-line bg-paper p-4">
              <h3 className="text-sm font-extrabold text-navy-900">تغيير كلمة مرور المدير</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-semibold">كلمة المرور الحالية<input type="password" autoComplete="current-password" value={curPw} onChange={(e) => setCurPw(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-3" dir="ltr" /></label>
                <label className="text-xs font-semibold">كلمة المرور الجديدة (10+ أحرف)<input type="password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-3" dir="ltr" /></label>
                <label className="text-xs font-semibold">تأكيد كلمة المرور الجديدة<input type="password" autoComplete="new-password" value={newPwConfirm} onChange={(e) => setNewPwConfirm(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-line bg-white px-3" dir="ltr" /></label>
              </div>
              <button type="button" onClick={() => void handleRotatePassword()} disabled={!storageReady || rotatingPw || !curPw || newPw.length < 10 || newPw !== newPwConfirm} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-xs font-bold text-accent-ink disabled:opacity-50">
                <LockKeyhole size={14} /> {rotatingPw ? "جارٍ التحديث..." : "تحديث كلمة مرور المدير"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-6 text-muted">أنشئ كلمة مرور لا تقل عن 10 أحرف. تُخزّن بصمة مشتقة بخوارزمية PBKDF2-SHA256 مع ملح عشوائي، ولا تُخزّن كلمة المرور نفسها.</p>
            <label className="block text-sm font-semibold">كلمة مرور المدير<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" /></label>
            <label className="block text-sm font-semibold">تأكيد كلمة المرور<input type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" /></label>
            <button onClick={() => void setupManagerPassword()} disabled={!storageReady || savingPassword || password.length < 10 || password !== confirmation} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-accent-ink disabled:opacity-50"><LockKeyhole size={16} />{savingPassword ? "جارٍ الإعداد..." : "إعداد كلمة مرور المدير"}</button>
          </div>
        )}
        <p className="mt-4 border-t border-line pt-3 text-xs leading-6 text-warn">تنبيه أمني: هذه حماية محلية على الجهاز وليست مصادقة خادمية، ولا تحمي من شخص يملك وصولاً تقنياً كاملاً إلى ملفات المتصفح أو أدوات المطور.</p>
      </section>

      <section className="no-print rounded-xl border border-line bg-white p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-blue-soft text-blue-mid"><ArrowRightLeft size={21} /></div>
          <div><h2 className="font-extrabold text-navy-900">ترحيل العملة الأساسية</h2><p className="text-xs text-muted">معاينة منفصلة بسعر حالي أو سعر مخصص ثم اعتماد بكلمة مرور المدير مع نسخة احتياطية وسجل تدقيق.</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-sm font-semibold">العملة المستهدفة
            <select value={target} onChange={(e) => { setTarget(e.target.value as CurCode); setPreview(null); setConfirmed(false); }} className="mt-1 h-10 w-full rounded-md border border-line px-3">
              <option value="YER">ريال يمني (YER)</option>
              <option value="SAR">ريال سعودي (SAR)</option>
              <option value="USD">دولار أمريكي (USD)</option>
            </select>
          </label>
          <label className="text-sm font-semibold">سعر صرف مخصص (اختياري)
            <input type="number" step="any" min="0.000001" value={customRate} onChange={(e) => { setCustomRate(e.target.value); setPreview(null); setConfirmed(false); }} placeholder={`تلقائي (${company.baseCurrency} لكل 1 ${target})`} className="num mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" />
          </label>
          <button onClick={createPreview} disabled={!storageReady || !!storageError || target === company.baseCurrency || migrating} className="h-10 rounded-lg bg-accent px-4 text-sm font-bold text-accent-ink disabled:opacity-50">إنشاء معاينة الترحيل</button>
        </div>
        {preview && !preview.ok && <p className="mt-3 rounded-lg border border-bad-border bg-bad-soft p-3 text-sm text-bad">{preview.error}</p>}
        {preview?.ok && (
          <div className="mt-4 space-y-4 rounded-lg border border-accent/30 bg-blue-soft p-4">
            <div><h3 className="font-extrabold text-navy-900">مراجعة ما قبل الاعتماد</h3><p className="mt-1 text-sm text-muted">الأساس الفعلي: {currencyName[preview.preview.audit.from]} ← الهدف: {currencyName[target]}.</p></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">سعر التحويل</p><p className="num mt-1 font-bold" dir="ltr">{preview.preview.audit.approvedRate}</p></div>
              <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">عامل التحويل</p><p className="num mt-1 font-bold" dir="ltr">{preview.preview.audit.factor}</p></div>
              <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">القيود</p><p className="num mt-1 font-bold">{preview.preview.audit.entriesCount}</p></div>
              <div className="rounded-md bg-white p-3"><p className="text-xs text-muted">الأصناف / الأطراف</p><p className="num mt-1 font-bold">{preview.preview.audit.itemsCount} / {preview.preview.audit.partiesCount}</p></div>
            </div>
            {preview.preview.items[0] && <p className="text-sm">مثال الصنف «{preview.preview.items[0].name}»: التكلفة بعد التحويل <b>{preview.preview.items[0].cost.toLocaleString("en-US")}</b>، والسعر <b>{preview.preview.items[0].price.toLocaleString("en-US")}</b>.</p>}
            {preview.preview.entries[0] && <p className="text-sm">مثال القيد «{preview.preview.entries[0].no}»: سعره التاريخي محفوظ، وسعر الأساس الجديد <b>{preview.preview.entries[0].baseRate?.toLocaleString("en-US")}</b>.</p>}
            <p className="text-xs leading-6 text-muted">مبالغ سطور القيود والمستندات بعملاتها الأصلية لا تتغير. الذي يتحول هو القيم المقومة بأساس الدفاتر: أسعار الأساس، الأصناف، حدود الائتمان وأسعار الصرف.</p>
            <div className="rounded-lg border border-warn-border bg-warn-soft p-3 text-sm text-warn"><AlertTriangle size={16} className="me-1 inline" /> لا يمكن التراجع بمجرد تغيير العملة مرة أخرى؛ أي عودة لاحقة تتطلب ترحيلاً جديداً بسعر معتمد جديد. ستُحفظ النسخة السابقة في النسخ الاحتياطية.</div>
            {!passwordReady ? <p className="text-sm font-semibold text-bad">لا يمكن الاعتماد قبل إعداد كلمة مرور المدير أعلاه.</p> : (
              <div className="space-y-3 border-t border-accent/30 pt-3">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" /> أؤكد أنني راجعت سعر التحويل والنتائج وأوافق على ترحيل قاعدة البيانات بالكامل إلى {currencyName[target]}.</label>
                <label className="block text-sm font-semibold">أعد إدخال كلمة مرور المدير<input type="password" autoComplete="current-password" value={approvalPassword} onChange={(e) => setApprovalPassword(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line px-3" dir="ltr" /></label>
                <button onClick={() => void approveMigration()} disabled={!confirmed || approvalPassword.length < 10 || migrating} className="h-10 rounded-lg bg-ok-btn px-4 text-sm font-bold text-white disabled:opacity-50">{migrating ? "جارٍ حفظ الترحيل ذرياً..." : "اعتماد الترحيل وحفظ النسخة الاحتياطية"}</button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-white p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-navy-50 text-navy-800"><History size={18} /></div>
            <div>
              <h2 className="text-sm font-extrabold text-navy-900">سجل ترحيلات العملة السابقة</h2>
              <p className="text-[11px] text-muted">توثيق غير قابل للتعديل لكل عملية ترحيل عملة معتمدة على هذا الجهاز.</p>
            </div>
          </div>
          <Badge tone="navy">{migrationAudit.length} عملية</Badge>
        </div>
        {migrationAudit.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-paper p-4 text-center text-xs text-muted">لا توجد عمليات ترحيل عملة مسجلة بعد.</p>
        ) : (
          <>
            <div className="divide-y divide-line rounded-lg border border-line md:hidden">
              {migrationAudit.map((row) => (
                <div key={row.id} className="space-y-1 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-navy-900">{row.from} ← {row.to}</span>
                    <span className="num text-[11px] text-muted">{fmtDate(row.at.slice(0, 10))}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted">
                    <span>السعر: <b className="num text-ink">{row.approvedRate}</b></span>
                    <span>العامل: <b className="num text-ink">{row.factor}</b></span>
                    <span>المعتمد: <b className="text-ink">{row.approvedBy}</b></span>
                  </div>
                </div>
              ))}
            </div>
            <div className="scroll-thin hidden overflow-x-auto rounded-lg border border-line md:block">
              <table className="w-full min-w-[640px] text-xs">
                <thead className="bg-navy-50 font-bold text-navy-900">
                  <tr>
                    <th className="px-3 py-2 text-start">التاريخ</th>
                    <th className="px-3 py-2 text-center">المسار</th>
                    <th className="px-3 py-2 text-end">سعر التحويل</th>
                    <th className="px-3 py-2 text-end">العامل</th>
                    <th className="px-3 py-2 text-center">القيود / الأصناف / الأطراف</th>
                    <th className="px-3 py-2 text-start">المعتمد</th>
                  </tr>
                </thead>
                <tbody>
                  {migrationAudit.map((row) => (
                    <tr key={row.id} className="border-t border-line">
                      <td className="num px-3 py-2">{fmtDate(row.at.slice(0, 10))}</td>
                      <td className="px-3 py-2 text-center font-bold"><Badge tone="blue">{row.from} ← {row.to}</Badge></td>
                      <td className="num px-3 py-2 text-end">{row.approvedRate}</td>
                      <td className="num px-3 py-2 text-end">{row.factor}</td>
                      <td className="num px-3 py-2 text-center">{row.entriesCount} / {row.itemsCount} / {row.partiesCount}</td>
                      <td className="px-3 py-2 font-semibold">{row.approvedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <div className="no-print rounded-lg bg-blue-soft p-3 text-xs leading-relaxed text-blue-mid">تُحفظ البيانات محلياً على الجهاز، ولا يلزم اتصال بالإنترنت أو تسجيل دخول سحابي.</div>
    </div>
  );
}
