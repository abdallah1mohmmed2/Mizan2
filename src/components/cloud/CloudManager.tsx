"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { useCloudAuth } from "@/components/cloud/CloudAuthProvider";
import { Badge, Btn, ErrorList, Field, Panel, inputCls } from "@/components/ui/ui";
import { ROLE_LABEL } from "@/lib/batch3-erp";
import {
  checkWorkspaceSyncState,
  createCloudWorkspaceFromSnapshot,
  getWorkspaceMeta,
  listSyncLogs,
  listWorkspaceMembers,
  logCloudAction,
  pullSnapshotFromWorkspace,
  pushSnapshotToWorkspace,
  readSyncAnchor,
  removeWorkspaceMember,
  saveSyncAnchor,
  upsertWorkspaceMember,
  type SyncLogDoc,
  type WorkspaceDoc,
  type WorkspaceMemberDoc,
} from "@/lib/cloud-sync";
import { extractRetailCycleCounts, mergeSnapshotsForRetailSync, type SyncDiffState } from "@/lib/cloud-sync-utils";
import {
  detectOverReturnedSales,
  loadRetailCycleStateSafe,
  mergeRetailCycleStates,
  readRetailCycleSyncBase,
  saveRetailCycleSyncBase,
  validateMergeEntriesNoOverReturns,
  type OverReturnViolation,
} from "@/lib/retail-supply-engine";
import type { UserRole } from "@/lib/demo-data";

const ROLES: UserRole[] = ["admin", "accountant", "sales", "warehouse", "viewer"];

export function CloudManager() {
  const { company, activeCompanyId, getCurrentSnapshot, restoreBackup, toast } = useApp();
  const {
    user,
    authReady,
    isGlobalAdmin,
    workspaces,
    selectedWorkspaceId,
    setSelectedWorkspaceId,
    loadingWorkspaces,
    authError,
    refreshWorkspaces,
    signInGoogle,
    signOutCloud,
  } = useCloudAuth();

  const [newWsName, setNewWsName] = useState("");
  const [workspace, setWorkspace] = useState<WorkspaceDoc | null>(null);
  const [members, setMembers] = useState<WorkspaceMemberDoc[]>([]);
  const [logs, setLogs] = useState<SyncLogDoc[]>([]);
  const [diff, setDiff] = useState<SyncDiffState | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [overReturnViolations, setOverReturnViolations] = useState<OverReturnViolation[]>([]);

  // Member invite state
  const [memberUid, setMemberUid] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberName, setMemberName] = useState("");
  const [memberRole, setMemberRole] = useState<UserRole>("accountant");

  const activeRef = workspaces.find((w) => w.workspaceId === selectedWorkspaceId) ?? null;
  const myRole: UserRole | null = isGlobalAdmin
    ? "admin"
    : activeRef?.role ?? (workspace?.ownerId === user?.uid ? "admin" : null);
  const canPush = myRole !== null && myRole !== "viewer";
  const canManage = myRole === "admin";

  const loadWorkspaceDetails = useCallback(
    async (wsId: string | null) => {
      if (!user || !wsId) {
        setWorkspace(null);
        setMembers([]);
        setLogs([]);
        setDiff(null);
        return;
      }
      setBusy(true);
      setErrors([]);
      try {
        const meta = await getWorkspaceMeta(wsId);
        if (!meta) {
          setWorkspace(null);
          setMembers([]);
          setLogs([]);
          setDiff(null);
          return;
        }
        setWorkspace(meta);
        const [memList, logList, syncCheck] = await Promise.all([
          listWorkspaceMembers(wsId),
          listSyncLogs(wsId),
          checkWorkspaceSyncState(wsId, activeCompanyId, getCurrentSnapshot()),
        ]);
        setMembers(memList);
        setLogs(logList);
        setDiff(syncCheck.diff);
      } catch (err) {
        setErrors([err instanceof Error ? err.message : "تعذر تحميل بيانات مساحة العمل السحابية."]);
      } finally {
        setBusy(false);
      }
    },
    [user, activeCompanyId, getCurrentSnapshot],
  );

  useEffect(() => {
    if (!authReady || !user || !selectedWorkspaceId) return;
    let cancelled = false;
    const run = async () => {
      try {
        const meta = await getWorkspaceMeta(selectedWorkspaceId);
        if (cancelled) return;
        if (!meta) {
          setWorkspace(null);
          setMembers([]);
          setLogs([]);
          setDiff(null);
          return;
        }
        setWorkspace(meta);
        const [memList, logList, syncCheck] = await Promise.all([
          listWorkspaceMembers(selectedWorkspaceId),
          listSyncLogs(selectedWorkspaceId),
          checkWorkspaceSyncState(selectedWorkspaceId, activeCompanyId, getCurrentSnapshot()),
        ]);
        if (cancelled) return;
        setMembers(memList);
        setLogs(logList);
        setDiff(syncCheck.diff);
      } catch (err) {
        if (!cancelled) {
          setErrors([err instanceof Error ? err.message : "تعذر تحميل بيانات مساحة العمل السحابية."]);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, selectedWorkspaceId, activeCompanyId, getCurrentSnapshot]);

  const handleCreateWorkspace = async () => {
    if (!user) return;
    setBusy(true);
    setErrors([]);
    try {
      const snap = getCurrentSnapshot();
      const created = await createCloudWorkspaceFromSnapshot(
        user,
        newWsName.trim() || company.name,
        snap,
      );
      const hasRetailPayload = Boolean(snap.retailCycle);
      const savedBase = saveRetailCycleSyncBase(activeCompanyId, created.workspaceId, snap.retailCycle);
      const baselineMissing = hasRetailPayload && !savedBase;
      saveSyncAnchor(activeCompanyId, {
        workspaceId: created.workspaceId,
        version: created.version,
        contentHash: created.contentHash,
        syncedAt: new Date().toISOString(),
        hasRetailBase: savedBase,
      });
      setNewWsName("");
      await refreshWorkspaces();
      setSelectedWorkspaceId(created.workspaceId);
      if (baselineMissing) {
        const msg =
          "تم رفع اللقطة الأولى لكن تعذر حفظ نقطة الأساس المحلية للدفعات والعروض؛ ستستخدم المزامنة التالية دمجاً ثنائياً محافظاً حتى تتحرر مساحة التخزين وتُعاد المزامنة.";
        setSyncWarning(msg);
        toast("warn", "اكتمل الإنشاء جزئياً — نقطة الأساس لم تُحفظ", msg);
      } else {
        setSyncWarning(null);
        toast("success", "تم إنشاء مساحة العمل السحابية", "تم رفع اللقطة الأولى بأمان.");
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر إنشاء مساحة العمل."]);
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async (forceOverwrite = false) => {
    if (!user || !workspace) return;
    setBusy(true);
    setErrors([]);
    try {
      const localSnap = getCurrentSnapshot();
      const check = await checkWorkspaceSyncState(workspace.id, activeCompanyId, localSnap);
      if (!forceOverwrite && check.diff.status === "conflict") {
        setDiff(check.diff);
        setWorkspace(check.workspace);
        setErrors(["تم اكتشاف تعارض متزامن بين الجهاز والسحابة؛ اختر طريقة الحل من بطاقة التعارض أدناه."]);
        return;
      }
      if (!forceOverwrite && check.diff.status === "cloud_ahead") {
        setDiff(check.diff);
        setWorkspace(check.workspace);
        setErrors(["توجد نسخة أحدث على السحابة؛ اسحبها أولاً أو اختر استبدال السحابة صراحةً."]);
        return;
      }
      const localRetail = loadRetailCycleStateSafe(activeCompanyId);
      if (!forceOverwrite && localRetail.status === "corrupt_blocked") {
        setErrors([
          "تم إيقاف الرفع إلى السحابة لأن سجل الدفعات/العروض المحلي تالف؛ استعد النسخة الاحتياطية أو صدّر السجل التالف من شاشة التجزئة أولاً حتى لا تُستبدل البيانات السحابية.",
        ]);
        return;
      }
      const localOverReturns = detectOverReturnedSales(localSnap.entries);
      if (localOverReturns.length > 0) {
        const first = localOverReturns[0];
        const msg = `أُوقف الرفع إلى السحابة قبل الاعتماد: تم رصد ${localOverReturns.length} مرتجع مبيعات زائد عن الكمية المباعة (أبرزها الفاتورة #${first.originalEntryNo} للصنف ${first.itemCode}: مباع ${first.soldQty} ومرتجع ${first.returnedQty}). عالج المرتجع الزائد أولاً.`;
        setOverReturnViolations(localOverReturns);
        setErrors([msg]);
        toast("error", "تم إيقاف الرفع بسبب مرتجعات زائدة", msg);
        return;
      }
      setOverReturnViolations([]);
      const pushed = await pushSnapshotToWorkspace({
        user,
        workspaceId: workspace.id,
        snapshot: localSnap,
        expectedCloudVersion: check.workspace.version,
        isConflictOverwrite: forceOverwrite,
      });
      const hasRetailPayload = Boolean(localSnap.retailCycle);
      const savedBase = saveRetailCycleSyncBase(activeCompanyId, workspace.id, localSnap.retailCycle);
      const baselineMissing = hasRetailPayload && !savedBase;
      saveSyncAnchor(activeCompanyId, {
        workspaceId: workspace.id,
        version: pushed.version,
        contentHash: pushed.contentHash,
        syncedAt: new Date().toISOString(),
        hasRetailBase: savedBase,
      });
      await loadWorkspaceDetails(workspace.id);
      if (baselineMissing) {
        const msg =
          `تم رفع الإصدار v${pushed.version} لكن تعذر حفظ نقطة الأساس المحلية؛ المزامنة غير مكتملة بالكامل وقد تستخدم المزامنة القادمة دمجاً ثنائياً محافظاً. وفّر مساحة تخزين وأعد المزامنة.`;
        setSyncWarning(msg);
        toast("warn", "رفع جزئي — تعذر حفظ نقطة الأساس المحلية", msg);
      } else {
        setSyncWarning(null);
        toast("success", "اكتمل الرفع إلى السحابة", `الإصدار الحالي: v${pushed.version}`);
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر رفع البيانات إلى السحابة."]);
    } finally {
      setBusy(false);
    }
  };

  const handleSmartMergeRetail = async () => {
    if (!user || !workspace) return;
    setBusy(true);
    setErrors([]);
    try {
      const localSnap = getCurrentSnapshot();
      const pulled = await pullSnapshotFromWorkspace(workspace.id);

      // PRE-COMMIT GATE: Detect over-returned / duplicate sales across BOTH devices
      // BEFORE applying the merged snapshot locally or pushing anything to the cloud.
      const returnGate = validateMergeEntriesNoOverReturns(localSnap.entries, pulled.snapshot.entries);
      if (!returnGate.ok) {
        setOverReturnViolations(returnGate.violations);
        setErrors([returnGate.error]);
        setSyncWarning(null);
        toast("error", "أُوقف الدمج والرفع — تعارض مرتجعات زائدة", returnGate.error);
        return;
      }
      setOverReturnViolations([]);

      const baseRc = readRetailCycleSyncBase(activeCompanyId, workspace.id);
      const baseSnap = baseRc ? { ...localSnap, retailCycle: baseRc } : null;
      const mergedSnap = mergeSnapshotsForRetailSync(
        localSnap,
        pulled.snapshot,
        baseSnap,
        (localRc, remoteRc, bRc) => mergeRetailCycleStates(localRc, remoteRc, bRc),
      );
      const applied = await restoreBackup(mergedSnap);
      if (!applied.ok) {
        setErrors([applied.error ?? "تعذر تطبيق النسخة المدمجة محلياً."]);
        return;
      }
      const counts = extractRetailCycleCounts(mergedSnap);
      const mergeModeNote = baseRc
        ? "دمج ثلاثي دقيق بالاستناد إلى نقطة المزامنة السابقة"
        : "دمج ثنائي محافظ (لا توجد نقطة مزامنة سابقة محفوظة لهذا المسار)";
      const pushed = await pushSnapshotToWorkspace({
        user,
        workspaceId: workspace.id,
        snapshot: mergedSnap,
        expectedCloudVersion: pulled.workspace.version,
        isConflictOverwrite: false,
        note: `${mergeModeNote} للدفعات (${counts.batches}) والعروض (${counts.promos}) والولاء (${counts.loyaltyAccounts}).`,
      });
      const hasRetailPayload = Boolean(mergedSnap.retailCycle);
      const savedBase = saveRetailCycleSyncBase(activeCompanyId, workspace.id, mergedSnap.retailCycle);
      const baselineMissing = hasRetailPayload && !savedBase;
      saveSyncAnchor(activeCompanyId, {
        workspaceId: workspace.id,
        version: pushed.version,
        contentHash: pushed.contentHash,
        syncedAt: new Date().toISOString(),
        hasRetailBase: savedBase,
      });
      await loadWorkspaceDetails(workspace.id);
      if (baselineMissing) {
        const msg =
          `تم دمج ورفع الإصدار v${pushed.version} لكن تعذر حفظ نقطة الأساس المحلية؛ المزامنة غير مكتملة بالكامل وستعود المزامنة القادمة للدمج الثنائي المحافظ حتى إعادة الحفظ.`;
        setSyncWarning(msg);
        toast("warn", "دمج جزئي — تعذر حفظ نقطة الأساس المحلية", msg);
      } else {
        setSyncWarning(null);
        toast(
          "success",
          baseRc ? "تم الدمج الثلاثي للدفعات والعروض والولاء بنجاح" : "تم الدمج المحافظ للدفعات والعروض والولاء",
          `الإصدار الجديد: v${pushed.version} (${counts.batches} دفعة · ${counts.promos} عرض · ${counts.loyaltyAccounts} عميل ولاء)`,
        );
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر تنفيذ الدمج الذكي بين الجهاز والسحابة."]);
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    if (!user || !workspace) return;
    setBusy(true);
    setErrors([]);
    try {
      const pulled = await pullSnapshotFromWorkspace(workspace.id);
      const res = await restoreBackup(pulled.snapshot);
      if (!res.ok) {
        setErrors([res.error ?? "تعذر تطبيق النسخة السحابية محلياً."]);
        return;
      }
      const hasRetailPayload = Boolean(pulled.snapshot.retailCycle);
      const savedBase = saveRetailCycleSyncBase(activeCompanyId, pulled.workspace.id, pulled.snapshot.retailCycle);
      const baselineMissing = hasRetailPayload && !savedBase;
      saveSyncAnchor(activeCompanyId, {
        workspaceId: pulled.workspace.id,
        version: pulled.workspace.version,
        contentHash: pulled.workspace.contentHash,
        syncedAt: new Date().toISOString(),
        hasRetailBase: savedBase,
      });
      await logCloudAction({
        user,
        workspaceId: pulled.workspace.id,
        action: "pull",
        version: pulled.workspace.version,
        note: baselineMissing
          ? `سحب النسخة السحابية v${pulled.workspace.version} مع تحذير: تعذر حفظ نقطة الأساس المحلية.`
          : `سحب النسخة السحابية v${pulled.workspace.version} مع حفظ نسخة أمان محلية.`,
      });
      await loadWorkspaceDetails(pulled.workspace.id);
      if (baselineMissing) {
        const msg =
          `تم سحب v${pulled.workspace.version} لكن تعذر حفظ نقطة الأساس المحلية؛ المزامنة غير مكتملة بالكامل وقد تستخدم المزامنة القادمة دمجاً ثنائياً محافظاً.`;
        setSyncWarning(msg);
        toast("warn", "سحب جزئي — تعذر حفظ نقطة الأساس المحلية", msg);
      } else {
        setSyncWarning(null);
        toast("success", "تمت المزامنة من السحابة", `تم حفظ نسخة أمان محلية قبل تطبيق v${pulled.workspace.version}.`);
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر سحب البيانات من السحابة."]);
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async () => {
    if (!user || !workspace) return;
    if (!memberUid.trim() || !memberName.trim()) {
      setErrors(["يرجى إدخال معرّف المستخدم (UID) واسم العضو."]);
      return;
    }
    setBusy(true);
    setErrors([]);
    try {
      await upsertWorkspaceMember({
        actor: user,
        workspace,
        memberUid,
        email: memberEmail,
        displayName: memberName,
        role: memberRole,
      });
      setMemberUid("");
      setMemberEmail("");
      setMemberName("");
      await loadWorkspaceDetails(workspace.id);
      toast("success", "تم تحديث صلاحيات العضو بنجاح");
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر حفظ بيانات العضو."]);
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMemberRole = async (m: WorkspaceMemberDoc, role: UserRole) => {
    if (!user || !workspace) return;
    setBusy(true);
    setErrors([]);
    try {
      await upsertWorkspaceMember({
        actor: user,
        workspace,
        memberUid: m.uid,
        email: m.email,
        displayName: m.displayName,
        role,
      });
      await loadWorkspaceDetails(workspace.id);
      toast("success", "تم تحديث دور العضو", `${m.displayName} ← ${ROLE_LABEL[role]}`);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر تعديل الدور."]);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (m: WorkspaceMemberDoc) => {
    if (!user || !workspace) return;
    setBusy(true);
    setErrors([]);
    try {
      await removeWorkspaceMember({ actor: user, workspace, memberUid: m.uid });
      await loadWorkspaceDetails(workspace.id);
      toast("info", "تمت إزالة العضو", m.displayName);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "تعذر إزالة العضو."]);
    } finally {
      setBusy(false);
    }
  };

  const copyUid = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      toast("success", "تم نسخ معرّف المستخدم (UID)");
    } catch {
      toast("warn", "تعذر النسخ التلقائي", user.uid);
    }
  };

  const anchor = activeCompanyId ? readSyncAnchor(activeCompanyId) : null;

  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">
            الإدارة والنظام / <span className="font-bold text-navy-800">المزامنة السحابية والصلاحيات</span>
          </nav>
          <h1 className="text-xl font-extrabold text-navy-900 md:text-2xl">
            المزامنة السحابية والمصادقة متعددة المستخدمين
          </h1>
          <p className="text-xs text-muted">
            طبقة سحابية اختيارية مبنية على Firebase Auth وFirestore مع عزل الأدوار (RBAC) وكشف التعارضات بين الأجهزة دون تعطيل العمل المحلي أو دون اتصال.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Badge tone="green">متصل: {user.email || user.displayName}</Badge>
              <Btn size="sm" variant="ghost" onClick={() => void signOutCloud()}>
                <LogOut size={14} /> تسجيل الخروج
              </Btn>
            </>
          ) : (
            <Badge tone="gray">
              <CloudOff size={13} className="inline me-1" /> وضع محلي فقط (غير مسجّل سحابياً)
            </Badge>
          )}
        </div>
      </header>

      <ErrorList errors={[...(authError ? [authError] : []), ...errors]} />

      {!authReady ? (
        <Panel title="جارٍ التحقق من الجلسة السحابية…" bodyClass="p-6 text-center text-sm text-muted">
          يرجى الانتظار لحظات.
        </Panel>
      ) : !user ? (
        <Panel
          title="تسجيل الدخول السحابي الاختياري"
          icon={<Cloud size={16} className="text-blue-mid" />}
          bodyClass="p-6 space-y-4"
        >
          <p className="text-sm leading-relaxed text-ink">
            يستمر ميزان الذكي بالعمل محلياً بشكل كامل داخل متصفحك (IndexedDB). سجّل الدخول بحساب Google لتفعيل:
          </p>
          <ul className="grid grid-cols-1 gap-2 text-xs text-muted sm:grid-cols-3">
            <li className="rounded-lg border border-line bg-slate-50 p-3 font-semibold text-navy-900">
              1. صلاحيات متعددة المستخدمين (RBAC) موثقة على الخادم عبر قواعد Firestore
            </li>
            <li className="rounded-lg border border-line bg-slate-50 p-3 font-semibold text-navy-900">
              2. مزامنة آمنة مجزأة ببصمة SHA-256 بين عدة أجهزة
            </li>
            <li className="rounded-lg border border-line bg-slate-50 p-3 font-semibold text-navy-900">
              3. كشف تعارض الإصدارات ومعالجته قبل أي استبدال
            </li>
          </ul>
          <Btn
            variant="primary"
            onClick={() =>
              void signInGoogle().then((r) => {
                if (!r.ok && r.error) toast("error", "تعذر تسجيل الدخول", r.error);
                else toast("success", "تم تسجيل الدخول السحابي بنجاح");
              })
            }
          >
            <LogIn size={16} /> تسجيل الدخول بحساب Google
          </Btn>
        </Panel>
      ) : (
        <>
          {/* User Identity & Workspaces */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Panel
              title="هوية الحساب السحابي"
              icon={<ShieldCheck size={16} className="text-blue-mid" />}
              bodyClass="p-4 space-y-3 text-xs"
            >
              <div>
                <div className="text-muted">الاسم</div>
                <div className="font-bold text-navy-900">{user.displayName || "—"}</div>
              </div>
              <div>
                <div className="text-muted">البريد الإلكتروني</div>
                <div className="font-bold text-navy-900" dir="ltr">{user.email || "—"}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={user.emailVerified ? "green" : "amber"}>
                  {user.emailVerified ? "بريد موثق" : "بريد غير موثق"}
                </Badge>
                {isGlobalAdmin && <Badge tone="navy">مدير النظام العام</Badge>}
                {myRole && <Badge tone="blue">الدور في المساحة: {ROLE_LABEL[myRole]}</Badge>}
              </div>
              <div className="rounded-md border border-line bg-slate-50 p-2">
                <div className="mb-1 text-[11px] font-bold text-muted">معرّف المستخدم (UID) للمشاركة مع مدير المساحة:</div>
                <div className="flex items-center gap-2">
                  <code dir="ltr" className="min-w-0 flex-1 truncate text-[11px] font-bold text-navy-900">
                    {user.uid}
                  </code>
                  <Btn size="sm" variant="ghost" onClick={() => void copyUid()}>
                    <Copy size={13} /> نسخ
                  </Btn>
                </div>
              </div>
            </Panel>

            <Panel
              title="مساحات العمل السحابية"
              icon={<Cloud size={16} className="text-blue-mid" />}
              className="lg:col-span-2"
              bodyClass="p-4 space-y-3"
            >
              <div className="flex flex-wrap items-end gap-2">
                <Field label="اسم مساحة عمل سحابية جديدة" className="min-w-52 flex-1">
                  <input
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    placeholder={company.name}
                    className={inputCls}
                  />
                </Field>
                <Btn variant="primary" disabled={busy || !user.emailVerified} onClick={() => void handleCreateWorkspace()}>
                  <Plus size={15} /> إنشاء ورفع الشركة الحالية
                </Btn>
                <Btn variant="ghost" disabled={loadingWorkspaces} onClick={() => void refreshWorkspaces()}>
                  <RefreshCw size={15} />
                </Btn>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {workspaces.map((ws) => {
                  const active = ws.workspaceId === selectedWorkspaceId;
                  return (
                    <button
                      key={ws.workspaceId}
                      onClick={() => setSelectedWorkspaceId(ws.workspaceId)}
                      className={`rounded-lg border p-3 text-start transition ${
                        active ? "border-navy-800 bg-navy-50" : "border-line bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-bold text-navy-900">{ws.name}</span>
                        <Badge tone={active ? "navy" : "gray"}>{ROLE_LABEL[ws.role]}</Badge>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-muted" dir="ltr">
                        <span>{ws.baseCurrency}</span>
                        <span>•</span>
                        <span className="truncate">{ws.workspaceId}</span>
                      </div>
                    </button>
                  );
                })}
                {workspaces.length === 0 && (
                  <p className="col-span-full rounded-md bg-slate-50 p-4 text-center text-xs text-muted">
                    لا توجد مساحات عمل مرتبطة بحسابك بعد. أنشئ مساحة عمل سحابية لرفع الشركة الحالية أو اطلب من مديرك إضافة معرّفك (UID).
                  </p>
                )}
              </div>
            </Panel>
          </div>

          {/* Sync Status & Conflict Resolution */}
          {workspace && diff && (
            <Panel
              title={`حالة المزامنة — ${workspace.name} (v${workspace.version})`}
              icon={
                diff.status === "conflict" ? (
                  <AlertTriangle size={16} className="text-bad" />
                ) : diff.status === "in_sync" ? (
                  <CheckCircle2 size={16} className="text-ok" />
                ) : (
                  <Cloud size={16} className="text-blue-mid" />
                )
              }
              bodyClass="p-4 space-y-4"
            >
              <div
                className={`rounded-lg border p-3 text-xs font-semibold ${
                  diff.status === "in_sync"
                    ? "border-emerald-200 bg-ok-soft text-ok"
                    : diff.status === "conflict"
                      ? "border-red-200 bg-bad-soft text-bad"
                      : "border-blue-200 bg-blue-soft text-blue-mid"
                }`}
              >
                {diff.reason}
                {anchor && anchor.workspaceId === workspace.id && (
                  <span className="ms-2 font-normal opacity-80">
                    (آخر مزامنة مرجعية: v{anchor.version})
                  </span>
                )}
                {anchor && anchor.workspaceId === workspace.id && anchor.hasRetailBase !== undefined && (
                  <span className="ms-2 inline-block">
                    <Badge tone={anchor.hasRetailBase ? "green" : "amber"}>
                      {anchor.hasRetailBase ? "نقطة الأساس محفوظة (دمج ثلاثي)" : "نقطة الأساس مفقودة (دمج ثنائي محافظ)"}
                    </Badge>
                  </span>
                )}
              </div>

              {overReturnViolations.length > 0 && (
                <div
                  role="alert"
                  data-testid="cloud-over-return-blocker"
                  className="space-y-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900"
                >
                  <div className="flex items-start gap-2 font-bold">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-rose-600" />
                    <div>
                      <div>أُوقف الاعتماد والرفع قبل التعديل: رُصدت مرتجعات مبيعات زائدة أو مكررة ({overReturnViolations.length})</div>
                      <p className="mt-0.5 font-normal text-rose-800">
                        لم يتم تطبيق النسخة المدمجة محلياً ولم يُرفع أي تحديث إلى السحابة. اعكس أو عدّل المرتجع الزائد من شاشة المرتجعات أو القيود ثم أعد الدمج.
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded border border-rose-200 bg-white">
                    <table className="w-full min-w-[480px] text-[11px]">
                      <thead className="bg-rose-100/70 font-bold text-rose-900">
                        <tr>
                          <th className="px-2 py-1.5 text-start">الفاتورة</th>
                          <th className="px-2 py-1.5 text-start">الصنف</th>
                          <th className="px-2 py-1.5 text-start">الدفعة</th>
                          <th className="px-2 py-1.5 text-center">المباع</th>
                          <th className="px-2 py-1.5 text-center">المرتجع</th>
                          <th className="px-2 py-1.5 text-center">الزيادة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overReturnViolations.map((v, i) => (
                          <tr key={`${v.originalEntryId}-${v.itemCode}-${v.batchId ?? "all"}-${i}`} className="border-t border-rose-100">
                            <td className="num px-2 py-1 font-semibold">#{v.originalEntryNo}</td>
                            <td className="px-2 py-1 font-mono" dir="ltr">{v.itemCode}</td>
                            <td className="px-2 py-1 font-mono" dir="ltr">{v.batchId ?? "إجمالي الفاتورة"}</td>
                            <td className="num px-2 py-1 text-center">{v.soldQty}</td>
                            <td className="num px-2 py-1 text-center font-bold text-rose-700">{v.returnedQty}</td>
                            <td className="num px-2 py-1 text-center font-bold text-rose-700">+{v.excessQty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(syncWarning || (anchor && anchor.workspaceId === workspace.id && anchor.hasRetailBase === false)) && (
                <div
                  role="alert"
                  data-testid="sync-baseline-warning"
                  className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900"
                >
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
                  <div>
                    <div>تحذير: المزامنة غير مكتملة بالكامل — لم تُحفظ نقطة الأساس المحلية للدفعات والعروض</div>
                    <p className="mt-0.5 font-normal text-amber-800">
                      {syncWarning ||
                        "ستستخدم المزامنة التالية دمجاً ثنائياً محافظاً بدلاً من الدمج الثلاثي الدقيق حتى تتحرر مساحة التخزين وتُعاد المزامنة (رفع أو سحب)."}
                    </p>
                  </div>
                </div>
              )}

              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[560px] text-xs">
                  <thead className="bg-navy-50 font-bold text-navy-900">
                    <tr>
                      <th className="px-3 py-2 text-start">العنصر</th>
                      <th className="px-3 py-2 text-center">النسخة المحلية</th>
                      <th className="px-3 py-2 text-center">النسخة السحابية (v{workspace.version})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["القيود اليومية", diff.localCounts.entries, diff.cloudCounts.entries],
                      ["الحسابات", diff.localCounts.accounts, diff.cloudCounts.accounts],
                      ["العملاء والموردون", diff.localCounts.parties, diff.cloudCounts.parties],
                      ["الأصناف", diff.localCounts.items, diff.cloudCounts.items],
                      ["الفروع", diff.localCounts.branches, diff.cloudCounts.branches],
                    ].map(([label, loc, cld]) => (
                      <tr key={String(label)} className="border-t border-line">
                        <td className="px-3 py-2 font-semibold">{label}</td>
                        <td className="num px-3 py-2 text-center font-bold">{loc}</td>
                        <td className={`num px-3 py-2 text-center font-bold ${loc !== cld ? "text-warn" : "text-ok"}`}>
                          {cld}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-line bg-slate-50">
                      <td className="px-3 py-2 font-semibold">بصمة SHA-256</td>
                      <td className="px-3 py-2 text-center font-mono text-[11px]" dir="ltr">
                        {diff.localHash.slice(0, 16)}…
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-[11px]" dir="ltr">
                        {diff.cloudHash.slice(0, 16)}…
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Btn variant="primary" disabled={busy || !canPush || diff.status === "conflict"} onClick={() => void handlePush(false)}>
                  <ArrowUpFromLine size={15} /> رفع المحلي إلى السحابة
                </Btn>
                <Btn disabled={busy} onClick={() => void handlePull()}>
                  <ArrowDownToLine size={15} /> سحب السحابة (مع نسخة أمان محلية)
                </Btn>
                {diff.status === "conflict" && canPush && (
                  <Btn variant="outline" disabled={busy} onClick={() => void handleSmartMergeRetail()}>
                    <RefreshCw size={15} /> دمج ذكي للدفعات والعروض والولاء ورفع المدمج
                  </Btn>
                )}
                {diff.status === "conflict" && canPush && (
                  <Btn variant="danger" disabled={busy} onClick={() => void handlePush(true)}>
                    <AlertTriangle size={15} /> اعتماد المحلي واستبدال السحابة
                  </Btn>
                )}
                <Btn variant="ghost" disabled={busy} onClick={() => void loadWorkspaceDetails(workspace.id)}>
                  <RefreshCw size={15} /> إعادة الفحص
                </Btn>
              </div>
              {!canPush && (
                <p className="text-[11px] text-warn">
                  دورك الحالي ({myRole ? ROLE_LABEL[myRole] : "مشاهد"}) للقراءة فقط؛ يمكنك سحب البيانات واستعراضها دون رفع تعديلات.
                </p>
              )}
            </Panel>
          )}

          {/* RBAC Team Members */}
          {workspace && (
            <Panel
              title="فريق العمل والصلاحيات السحابية (RBAC)"
              icon={<Users size={16} className="text-blue-mid" />}
              bodyClass="p-4 space-y-4"
            >
              {canManage && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
                  <Field label="معرّف المستخدم (UID)">
                    <input value={memberUid} onChange={(e) => setMemberUid(e.target.value)} dir="ltr" className={inputCls} placeholder="firebase uid" />
                  </Field>
                  <Field label="الاسم الكامل">
                    <input value={memberName} onChange={(e) => setMemberName(e.target.value)} className={inputCls} placeholder="سارة أحمد" />
                  </Field>
                  <Field label="البريد الإلكتروني (اختياري)">
                    <input value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} dir="ltr" className={inputCls} placeholder="user@example.com" />
                  </Field>
                  <Field label="الدور">
                    <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as UserRole)} className={inputCls}>
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                      ))}
                    </select>
                  </Field>
                  <Btn variant="primary" disabled={busy} onClick={() => void handleAddMember()}>
                    <Plus size={15} /> إضافة / تحديث
                  </Btn>
                </div>
              )}

              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[620px] text-[13px]">
                  <thead className="bg-navy-50 text-xs font-bold text-navy-900">
                    <tr>
                      <th className="px-3 py-2 text-start">العضو</th>
                      <th className="px-3 py-2 text-start">البريد</th>
                      <th className="px-3 py-2 text-start">UID</th>
                      <th className="px-3 py-2 text-center">الدور</th>
                      {canManage && <th className="px-3 py-2 text-center">إدارة</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const isOwner = m.uid === workspace.ownerId;
                      return (
                        <tr key={m.uid} className="border-t border-line">
                          <td className="px-3 py-2 font-bold">
                            {m.displayName} {isOwner && <Badge tone="navy">المالك</Badge>}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted" dir="ltr">{m.email || "—"}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-muted" dir="ltr">{m.uid.slice(0, 14)}…</td>
                          <td className="px-3 py-2 text-center">
                            {canManage && !isOwner ? (
                              <select
                                value={m.role}
                                onChange={(e) => void handleChangeMemberRole(m, e.target.value as UserRole)}
                                className="h-8 rounded border border-line bg-white px-2 text-xs font-bold"
                              >
                                {ROLES.map((r) => (
                                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                                ))}
                              </select>
                            ) : (
                              <Badge tone="blue">{ROLE_LABEL[m.role]}</Badge>
                            )}
                          </td>
                          {canManage && (
                            <td className="px-3 py-2 text-center">
                              {!isOwner && (
                                <Btn size="sm" variant="ghost" onClick={() => void handleRemoveMember(m)}>
                                  <Trash2 size={14} className="text-bad" />
                                </Btn>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {/* Immutable Cloud Audit Log */}
          {workspace && (
            <Panel title="سجل المزامنة والتدقيق السحابي (غير قابل للتعديل)" bodyClass="p-0">
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[600px] text-xs">
                  <thead className="bg-navy-50 font-bold text-navy-900">
                    <tr>
                      <th className="px-3 py-2 text-start">العملية</th>
                      <th className="px-3 py-2 text-start">المنفّذ</th>
                      <th className="px-3 py-2 text-center">الإصدار</th>
                      <th className="px-3 py-2 text-start">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id} className="border-t border-line">
                        <td className="px-3 py-2"><Badge tone="navy">{l.action}</Badge></td>
                        <td className="px-3 py-2" dir="ltr">{l.actorEmail}</td>
                        <td className="num px-3 py-2 text-center font-bold">v{l.version}</td>
                        <td className="px-3 py-2 text-muted">{l.note}</td>
                      </tr>
                    ))}
                    {logs.length === 0 && (
                      <tr><td colSpan={4} className="p-5 text-center text-muted">لا توجد أحداث مسجلة بعد.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
