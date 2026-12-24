"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Cloud, Download, Edit3, History, Info, KeyRound, Lock, Plus, Power, Printer, Search, ShieldCheck, Trash2, UserCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Modal, Panel, inputCls } from "@/components/ui/ui";
import { ROLE_LABEL, ROLE_PERMISSIONS } from "@/lib/batch3-erp";
import { downloadCsv } from "@/lib/reports";
import { fmtDate, localISODate } from "@/lib/format";
import { hashLocalPin, verifyLocalPin } from "@/lib/manager-auth";
import type { LocalUser, UserRole } from "@/lib/demo-data";

const ROLES: UserRole[] = ["admin", "accountant", "sales", "warehouse", "viewer"];

export function UsersManager() {
  const { localUsers, entries, company, addLocalUser, updateLocalUser, deleteLocalUser, setLocalUserActive, switchActiveUser, toast } = useApp();

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<UserRole>("accountant");
  const [newPin, setNewPin] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  const [editingUser, setEditingUser] = useState<LocalUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<UserRole>("accountant");
  const [editPin, setEditPin] = useState("");
  const [clearPin, setClearPin] = useState(false);

  const [pinTarget, setPinTarget] = useState<LocalUser | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<LocalUser | null>(null);

  const entriesCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      const key = (e.user || "").trim();
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [entries]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return localUsers.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "active" && !u.active) return false;
      if (statusFilter === "inactive" && u.active) return false;
      if (q && !`${u.username} ${u.displayName} ${ROLE_LABEL[u.role]}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [localUsers, search, roleFilter, statusFilter]);

  const countForUser = (u: LocalUser) =>
    (entriesCountByUser.get(u.displayName) ?? 0) +
    (u.username !== u.displayName ? (entriesCountByUser.get(u.username) ?? 0) : 0);

  const isCurrentUser = (u: LocalUser) =>
    company.user === u.displayName && company.role === ROLE_LABEL[u.role];

  const exportCsv = () => {
    downloadCsv(
      `local-users-${localISODate()}`,
      ["اسم الدخول", "الاسم الكامل", "الدور", "حماية PIN", "عدد القيود", "تاريخ الإضافة", "الحالة"],
      filteredUsers.map((u) => [
        u.username,
        u.displayName,
        ROLE_LABEL[u.role],
        u.pinHash ? "نعم" : "لا",
        countForUser(u),
        u.createdAt.slice(0, 10),
        u.active ? "نشط" : "موقوف",
      ]),
    );
  };

  const submitAdd = async () => {
    const pinClean = newPin.trim();
    if (pinClean && !/^\d{4,8}$/.test(pinClean)) {
      setErrors(["رمز PIN يجب أن يتكون من 4 إلى 8 أرقام."]);
      return;
    }
    const pinHash = pinClean ? await hashLocalPin(pinClean) : undefined;
    const res = addLocalUser({ username, displayName, role, pinHash });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة المستخدم."]); return; }
    setErrors([]);
    setUsername("");
    setDisplayName("");
    setNewPin("");
    toast("success", "تمت إضافة المشغل المحلي بنجاح");
  };

  const openEdit = (u: LocalUser) => {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditRole(u.role);
    setEditPin("");
    setClearPin(false);
  };

  const saveEdit = async () => {
    if (!editingUser) return;
    if (!editName.trim()) { toast("error", "تعذر التعديل", "الاسم الكامل مطلوب."); return; }
    const pinClean = editPin.trim();
    if (!clearPin && pinClean && !/^\d{4,8}$/.test(pinClean)) {
      toast("error", "رمز PIN غير صالح", "يجب أن يتكون رمز PIN من 4 إلى 8 أرقام.");
      return;
    }
    let pinHashPatch: string | null | undefined = undefined;
    if (clearPin) pinHashPatch = null;
    else if (pinClean) pinHashPatch = await hashLocalPin(pinClean);

    const res = updateLocalUser(editingUser.id, {
      displayName: editName.trim(),
      role: editRole,
      ...(pinHashPatch !== undefined ? { pinHash: pinHashPatch } : {}),
    });
    if (!res.ok) { toast("error", "تعذر التعديل", res.error); return; }
    toast("success", "تم تحديث بيانات المستخدم", editName.trim());
    setEditingUser(null);
  };

  const requestSwitch = (u: LocalUser) => {
    if (u.pinHash) {
      setPinTarget(u);
      setPinInput("");
      setPinError("");
      return;
    }
    const res = switchActiveUser(u.id);
    if (!res.ok) toast("error", "تعذر التبديل", res.error);
    else toast("success", "تم تبديل المشغل النشط", `${u.displayName} (${ROLE_LABEL[u.role]})`);
  };

  const confirmPinSwitch = async () => {
    if (!pinTarget || !pinTarget.pinHash) return;
    setVerifyingPin(true);
    try {
      const enteredPin = pinInput.trim();
      const validPin = await verifyLocalPin(enteredPin, pinTarget.pinHash);
      if (!validPin) {
        setPinError("رمز PIN غير صحيح.");
        return;
      }
      // Upgrade older unsalted hashes only after a successful verification.
      if (!pinTarget.pinHash.startsWith("PBKDF2-SHA256$")) {
        const migratedHash = await hashLocalPin(enteredPin);
        updateLocalUser(pinTarget.id, { pinHash: migratedHash });
      }
      const res = switchActiveUser(pinTarget.id);
      if (!res.ok) {
        setPinError(res.error ?? "تعذر تبديل المستخدم.");
        return;
      }
      toast("success", "تم تبديل المشغل النشط", `${pinTarget.displayName} (${ROLE_LABEL[pinTarget.role]})`);
      setPinTarget(null);
      setPinInput("");
      setPinError("");
    } finally {
      setVerifyingPin(false);
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteLocalUser(deleteTarget.id);
    if (!res.ok) { toast("error", "تعذر الحذف", res.error); return; }
    toast("success", "تم حذف المستخدم المحلي", deleteTarget.displayName);
    setDeleteTarget(null);
  };

  return (
    <div className="mx-auto max-w-[1250px] space-y-4">
      <div className="print-only mb-3 border-b-2 border-accent pb-2 text-center">
        <div className="text-lg font-extrabold">{company.name} — سجل المستخدمين المحليين</div>
        <div className="text-xs">عدد المستخدمين: {filteredUsers.length}</div>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="no-print mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">المستخدمون والصلاحيات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">المستخدمون والصلاحيات المحلية</h1>
          <p className="text-xs text-muted">إدارة مشغلي النظام على هذا الجهاز وحماية التبديل برمز PIN مع توثيق القيود اليومية.</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-1.5">
          <Badge tone="navy">المشغل النشط: {company.user} ({company.role})</Badge>
          <Link href="/audit" className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-white px-2.5 text-xs font-bold text-navy-800 hover:bg-surface-2">
            <History size={13} /> سجل التدقيق
          </Link>
          <Btn size="sm" onClick={exportCsv} disabled={filteredUsers.length === 0}><Download size={14} /> تصدير</Btn>
          <Btn size="sm" onClick={() => window.print()}><Printer size={14} /> طباعة</Btn>
        </div>
      </header>

      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-blue-soft p-3 text-xs text-blue-mid">
        <div className="flex items-start gap-2">
          <Info size={16} className="mt-0.5 shrink-0" />
          <span>
            تُحفظ صلاحيات المشغلين هنا محلياً على هذا الجهاز لتوثيق المسؤول في القيود. لتفعيل فرض الصلاحيات عبر الخادم (Server-side RBAC) ومزامنة عدة أجهزة استخدم شاشة «المزامنة السحابية».
          </span>
        </div>
        <Link href="/cloud" className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-bold text-accent-ink hover:bg-accent-hover">
          <Cloud size={14} /> إدارة الصلاحيات السحابية
        </Link>
      </div>

      <Panel title="إضافة مستخدم / مشغل محلي" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3" className="no-print">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="اسم الدخول *"><input value={username} onChange={(e) => setUsername(e.target.value)} className={inputCls} dir="ltr" placeholder="ahmed.h" /></Field>
          <Field label="الاسم الكامل *"><input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={inputCls} placeholder="مثال: أحمد محمد" /></Field>
          <Field label="الدور الوظيفي">
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className={inputCls}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          <Field label="رمز PIN (اختياري، 4-8 أرقام)"><input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} className={inputCls} dir="ltr" placeholder="••••" /></Field>
          <Btn variant="primary" onClick={() => void submitAdd()}><Plus size={15} /> إضافة المشغل</Btn>
        </div>
      </Panel>

      <Panel title={`سجل المستخدمين المحليين (${filteredUsers.length})`} icon={<ShieldCheck size={16} className="text-blue-mid" />}>
        <div className="no-print grid grid-cols-1 gap-2 border-b border-line p-3 sm:grid-cols-3">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputCls} h-9 ps-8`} placeholder="بحث باسم الدخول، الاسم، أو الدور…" />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as UserRole | "all")} className={`${inputCls} h-9`}>
            <option value="all">كل الأدوار</option>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")} className={`${inputCls} h-9`}>
            <option value="all">كل الحالات</option>
            <option value="active">نشط فقط</option>
            <option value="inactive">موقوف فقط</option>
          </select>
        </div>

        <div className="divide-y divide-line md:hidden">
          {filteredUsers.map((u) => {
            const isCurrent = isCurrentUser(u);
            const entCount = countForUser(u);
            return (
              <div key={u.id} className="space-y-2 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="num font-bold text-blue-mid" dir="ltr">{u.username}</span>
                    {u.pinHash && <span title="محمي برمز PIN" className="text-warn"><Lock size={12} /></span>}
                  </div>
                  <Badge tone={u.active ? "green" : "gray"}>{u.active ? "نشط" : "موقوف"}</Badge>
                </div>
                <div className="font-bold text-navy-900">{u.displayName}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <Badge tone="navy">{ROLE_LABEL[u.role]}</Badge>
                  <span>القيود: <b className="num text-ink">{entCount}</b> • <span className="num">{fmtDate(u.createdAt.slice(0, 10))}</span></span>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                  {isCurrent ? <Badge tone="green">نشط حالياً</Badge> : (
                    <Btn size="sm" disabled={!u.active} onClick={() => requestSwitch(u)}>
                      <UserCheck size={13} /> {u.pinHash ? "تبديل بـ PIN" : "تفعيل"}
                    </Btn>
                  )}
                  <Btn size="sm" variant="ghost" onClick={() => openEdit(u)} aria-label="تعديل المستخدم"><Edit3 size={13} className="text-blue-mid" /></Btn>
                  <Btn size="sm" variant="ghost" onClick={() => setLocalUserActive(u.id, !u.active)} aria-label="تبديل الحالة"><Power size={13} className={u.active ? "text-bad" : "text-ok"} /></Btn>
                  <Btn size="sm" variant="ghost" disabled={isCurrent} onClick={() => setDeleteTarget(u)} aria-label="حذف المستخدم"><Trash2 size={13} className="text-bad" /></Btn>
                </div>
              </div>
            );
          })}
          {filteredUsers.length === 0 && <div className="p-6 text-center text-xs text-muted">لا يوجد مستخدمون مطابقون.</div>}
        </div>

        <div className="scroll-thin hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[780px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">اسم الدخول</th>
                <th className="px-3 py-2 text-start">الاسم الكامل</th>
                <th className="px-3 py-2 text-start">الدور</th>
                <th className="px-3 py-2 text-center">PIN</th>
                <th className="px-3 py-2 text-center">القيود</th>
                <th className="px-3 py-2 text-start">تاريخ الإضافة</th>
                <th className="px-3 py-2 text-center">الحالة</th>
                <th className="no-print px-3 py-2 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isCurrent = isCurrentUser(u);
                const entCount = countForUser(u);
                return (
                  <tr key={u.id} className="border-t border-line">
                    <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{u.username}</td>
                    <td className="px-3 py-2 font-bold">{u.displayName}</td>
                    <td className="px-3 py-2"><Badge tone="navy">{ROLE_LABEL[u.role]}</Badge></td>
                    <td className="px-3 py-2 text-center">
                      {u.pinHash ? <Badge tone="amber"><Lock size={11} className="me-1" />مفعّل</Badge> : <span className="text-xs text-muted">—</span>}
                    </td>
                    <td className="num px-3 py-2 text-center font-semibold">{entCount}</td>
                    <td className="num px-3 py-2 text-xs">{fmtDate(u.createdAt.slice(0, 10))}</td>
                    <td className="px-3 py-2 text-center"><Badge tone={u.active ? "green" : "gray"}>{u.active ? "نشط" : "موقوف"}</Badge></td>
                    <td className="no-print px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        {isCurrent ? <Badge tone="green">نشط حالياً</Badge> : (
                          <Btn size="sm" disabled={!u.active} onClick={() => requestSwitch(u)}>
                            <UserCheck size={13} /> {u.pinHash ? "دخول بـ PIN" : "تفعيل"}
                          </Btn>
                        )}
                        <Btn size="sm" variant="ghost" onClick={() => openEdit(u)} title="تعديل" aria-label="تعديل"><Edit3 size={13} className="text-blue-mid" /></Btn>
                        <Btn size="sm" variant="ghost" onClick={() => setLocalUserActive(u.id, !u.active)} title={u.active ? "إيقاف" : "تفعيل"} aria-label="تبديل الحالة">
                          <Power size={13} className={u.active ? "text-bad" : "text-ok"} />
                        </Btn>
                        <Btn size="sm" variant="ghost" disabled={isCurrent} onClick={() => setDeleteTarget(u)} title="حذف" aria-label="حذف">
                          <Trash2 size={13} className="text-bad" />
                        </Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted">لا يوجد مستخدمون مطابقون.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="مصفوفة الصلاحيات المرجعية لكل دور" icon={<ShieldCheck size={16} className="text-blue-mid" />} bodyClass="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((r) => (
            <div key={r} className="rounded-lg border border-line bg-slate-50/50 p-3">
              <div className="mb-2 font-extrabold text-navy-900">{ROLE_LABEL[r]}</div>
              <div className="flex flex-wrap gap-1.5">
                {ROLE_PERMISSIONS[r].map((perm) => <Badge key={perm} tone="blue">{perm}</Badge>)}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {editingUser && (
        <Modal
          onClose={() => setEditingUser(null)}
          title={`تعديل المستخدم: ${editingUser.username}`}
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setEditingUser(null)}>إلغاء</Btn>
              <Btn variant="primary" onClick={() => void saveEdit()}>حفظ التعديلات</Btn>
            </div>
          }
        >
          <div className="space-y-3">
            <Field label="الاسم الكامل *"><input value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} /></Field>
            <Field label="الدور الوظيفي">
              <select value={editRole} onChange={(e) => setEditRole(e.target.value as UserRole)} className={inputCls}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Field>
            <Field label={editingUser.pinHash ? "تغيير رمز PIN (اتركه فارغاً للإبقاء)" : "تعيين رمز PIN جديد (4-8 أرقام)"}>
              <input type="password" inputMode="numeric" disabled={clearPin} value={editPin} onChange={(e) => setEditPin(e.target.value)} className={inputCls} dir="ltr" placeholder="••••" />
            </Field>
            {editingUser.pinHash && (
              <label className="flex items-center gap-2 text-xs text-bad">
                <input type="checkbox" checked={clearPin} onChange={(e) => setClearPin(e.target.checked)} />
                إلغاء رمز PIN الحالي لهذا المستخدم
              </label>
            )}
          </div>
        </Modal>
      )}

      {pinTarget && (
        <Modal
          onClose={() => { setPinTarget(null); setPinInput(""); setPinError(""); }}
          title={`تأكيد التبديل إلى ${pinTarget.displayName}`}
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Btn onClick={() => { setPinTarget(null); setPinInput(""); setPinError(""); }}>إلغاء</Btn>
              <Btn variant="primary" disabled={verifyingPin || !pinInput.trim()} onClick={() => void confirmPinSwitch()}>
                <KeyRound size={14} /> {verifyingPin ? "جارٍ التحقق…" : "تبديل المشغل"}
              </Btn>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-muted">هذا الحساب محمي برمز PIN محلي. أدخل الرمز لتفعيل الجلسة باسمه.</p>
            <Field label="رمز PIN">
              <input
                type="password"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => { setPinInput(e.target.value); setPinError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") void confirmPinSwitch(); }}
                className={inputCls}
                dir="ltr"
                placeholder="••••"
                autoFocus
              />
            </Field>
            {pinError && <p className="text-xs font-semibold text-bad">{pinError}</p>}
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          onClose={() => setDeleteTarget(null)}
          title="تأكيد حذف المستخدم المحلي"
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setDeleteTarget(null)}>إلغاء</Btn>
              <Btn variant="danger" onClick={confirmDelete}><Trash2 size={14} /> حذف نهائي</Btn>
            </div>
          }
        >
          <p className="text-sm text-ink">
            هل تريد حذف المستخدم <b>{deleteTarget.displayName}</b> (<span className="font-mono" dir="ltr">{deleteTarget.username}</span>)؟ تبقى القيود التاريخية المسجلة باسمه محفوظة دون تغيير.
          </p>
        </Modal>
      )}
    </div>
  );
}
