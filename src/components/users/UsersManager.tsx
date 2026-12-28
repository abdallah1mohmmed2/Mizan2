"use client";

import Link from "next/link";
import { useState } from "react";
import { Cloud, Info, Plus, Power, ShieldCheck, UserCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import { ROLE_LABEL, ROLE_PERMISSIONS } from "@/lib/batch3-erp";
import { fmtDate } from "@/lib/format";
import type { UserRole } from "@/lib/demo-data";

const ROLES: UserRole[] = ["admin", "accountant", "sales", "warehouse", "viewer"];

export function UsersManager() {
  const { localUsers, company, addLocalUser, setLocalUserActive, switchActiveUser, toast } = useApp();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<UserRole>("accountant");
  const [errors, setErrors] = useState<string[]>([]);

  const submitAdd = () => {
    const res = addLocalUser({ username, displayName, role });
    if (!res.ok) { setErrors([res.error ?? "تعذر إضافة المستخدم."]); return; }
    setErrors([]);
    setUsername("");
    setDisplayName("");
    toast("success", "تمت إضافة المشغل المحلي بنجاح");
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">الإدارة والنظام / <span className="font-bold text-navy-800">المستخدمون والصلاحيات</span></nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">المستخدمون والصلاحيات المحلية</h1>
          <p className="text-xs text-muted">إدارة مشغلي النظام على هذا الجهاز وتوثيق اسم المشغل النشط في القيود اليومية والورديات.</p>
        </div>
        <Badge tone="navy">المشغل النشط: {company.user} ({company.role})</Badge>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-soft p-3 text-xs text-blue-mid">
        <div className="flex items-start gap-2">
          <Info size={16} className="mt-0.5 shrink-0" />
          <span>
            يتيح هذا السجل إدارة المشغلين محلياً على هذا الجهاز لتوثيق المسؤول في القيود. لتفعيل المصادقة متعددة المستخدمين وصلاحيات الخادم (RBAC) عبر عدة أجهزة استخدم شاشة «المزامنة السحابية والصلاحيات».
          </span>
        </div>
        <Link href="/cloud" className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-navy-800 px-3 text-xs font-bold text-white hover:bg-navy-700">
          <Cloud size={14} /> إدارة الصلاحيات السحابية
        </Link>
      </div>

      <Panel title="إضافة مستخدم / مشغل محلي" icon={<Plus size={16} className="text-blue-mid" />} bodyClass="p-4 space-y-3">
        <ErrorList errors={errors} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <Field label="اسم الدخول"><input value={username} onChange={(e) => setUsername(e.target.value)} className={inputCls} dir="ltr" placeholder="ahmed.h" /></Field>
          <Field label="الاسم الكامل"><input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={inputCls} placeholder="مثال: أحمد محمد" /></Field>
          <Field label="الدور الوظيفي">
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className={inputCls}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          <Btn variant="primary" onClick={submitAdd}><Plus size={15} /> إضافة المشغل</Btn>
        </div>
      </Panel>

      <Panel title="سجل المستخدمين المحليين" icon={<ShieldCheck size={16} className="text-blue-mid" />}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[680px] text-[13px]">
            <thead className="bg-navy-50 text-xs font-bold text-navy-900">
              <tr>
                <th className="px-3 py-2 text-start">اسم الدخول</th>
                <th className="px-3 py-2 text-start">الاسم الكامل</th>
                <th className="px-3 py-2 text-start">الدور</th>
                <th className="px-3 py-2 text-start">تاريخ الإضافة</th>
                <th className="px-3 py-2 text-center">الحالة</th>
                <th className="px-3 py-2 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {localUsers.map((u) => {
                const isCurrent = company.user === u.displayName && company.role === ROLE_LABEL[u.role];
                return (
                  <tr key={u.id} className="border-t border-line">
                    <td className="num px-3 py-2 font-bold text-blue-mid" dir="ltr">{u.username}</td>
                    <td className="px-3 py-2 font-bold">{u.displayName}</td>
                    <td className="px-3 py-2"><Badge tone="navy">{ROLE_LABEL[u.role]}</Badge></td>
                    <td className="num px-3 py-2 text-xs">{fmtDate(u.createdAt.slice(0, 10))}</td>
                    <td className="px-3 py-2 text-center"><Badge tone={u.active ? "green" : "gray"}>{u.active ? "نشط" : "موقوف"}</Badge></td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-1.5">
                        {isCurrent ? <Badge tone="green">نشط حالياً</Badge> : (
                          <Btn size="sm" disabled={!u.active} onClick={() => {
                            const res = switchActiveUser(u.id);
                            if (!res.ok) toast("error", "تعذر التبديل", res.error);
                            else toast("success", "تم تبديل المشغل النشط", `${u.displayName} (${ROLE_LABEL[u.role]})`);
                          }}><UserCheck size={13} /> تفعيل</Btn>
                        )}
                        <Btn size="sm" variant="ghost" onClick={() => setLocalUserActive(u.id, !u.active)}><Power size={13} className={u.active ? "text-bad" : "text-ok"} /></Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {localUsers.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted">لا يوجد مستخدمون مضافون بعد. يتم توثيق العمليات حالياً باسم «{company.user}».</td></tr>}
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
    </div>
  );
}
