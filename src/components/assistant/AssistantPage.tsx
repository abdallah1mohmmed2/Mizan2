"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  WifiOff,
  Wrench,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { auth } from "@/lib/firebase";
import { answerQuestion, ASSISTANT_QUESTIONS, type AssistantAnswer } from "@/lib/accounting";
import { buildPosCheckoutPlan } from "@/lib/batch3-erp";
import { buildBalanceSheet, buildIncomeStatement, buildVatReport } from "@/lib/reports";
import { loadAllItemMeta } from "@/lib/items-pos-store";
import { localISODate, round2 } from "@/lib/format";
import { Badge, Btn, Panel } from "@/components/ui/ui";
import { VoiceInputButton } from "@/components/modals/quick/QuickWidgets";
import {
  executeAgentToolCall,
  recalculateDraftInvoice,
  type AgentToolContext,
  type DraftInvoiceData,
} from "@/services/ai/agentTools";
import { DraftInvoiceCard, type DraftInvoiceStatus } from "./DraftInvoiceCard";

interface LocalMsg {
  q: string;
  a: AssistantAnswer;
}

interface AgentDraftRecord {
  data: DraftInvoiceData;
  status: DraftInvoiceStatus;
  postedEntryNo?: string;
  posting?: boolean;
  error?: string | null;
}

interface AgentChatMessage {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  toolsUsed?: string[];
  draftIds?: string[];
}

type InteractionStep = Record<string, unknown>;

const MAX_TOOL_ROUNDS = 6;

const TOOL_LABELS: Record<string, string> = {
  search_customer: "بحث عن العميل محلياً",
  search_products: "فحص الأصناف والمخزون",
  draft_sale_invoice: "تجهيز مسودة الفاتورة",
};

const QUICK_AGENT_PROMPTS = [
  "محمد أحمد معه عصير وحليب وماء",
  "جهز فاتورة نقدية لصنفين من المخزون",
  "ابحث عن رصيد العميل وأصناف المشروبات",
];

export function AssistantPage() {
  const {
    activeCompanyId,
    entries,
    accounts,
    items,
    parties,
    warehouses,
    posShifts,
    company,
    money,
    checkoutPos,
    submitEntry,
    toast,
  } = useApp();

  const [mode, setMode] = useState<"agent" | "local">("agent");
  const [isOnline, setIsOnline] = useState<boolean>(
    () => (typeof navigator === "undefined" ? true : navigator.onLine),
  );

  // Local offline Q&A state
  const [localMsgs, setLocalMsgs] = useState<LocalMsg[]>([]);
  const [localText, setLocalText] = useState("");

  // AI Sales Agent state
  const [agentText, setAgentText] = useState("");
  const [agentMsgs, setAgentMsgs] = useState<AgentChatMessage[]>([]);
  const [historySteps, setHistorySteps] = useState<InteractionStep[]>([]);
  const [drafts, setDrafts] = useState<Record<string, AgentDraftRecord>>({});
  const [busy, setBusy] = useState(false);
  const [busyStatus, setBusyStatus] = useState<string>("");

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [agentMsgs, localMsgs, busy]);

  const activeShift = useMemo(
    () => posShifts.find((s) => s.status === "open"),
    [posShifts],
  );
  const activeWarehouseId = activeShift?.warehouseId ?? warehouses[0]?.id ?? "WH-MAIN";
  const defaultCashAccount = useMemo(
    () =>
      activeShift?.cashAccount ??
      accounts.find((a) => a.leaf && a.active !== false && a.role === "cash")?.code ??
      "1101",
    [activeShift, accounts],
  );

  const toolCtx: AgentToolContext = useMemo(
    () => ({
      parties,
      items,
      entries,
      warehouses,
      warehouseId: activeWarehouseId,
      itemMeta: typeof window !== "undefined" ? loadAllItemMeta(activeCompanyId) : {},
      defaultTaxRate: company.defaultTaxRate ?? 0,
    }),
    [parties, items, entries, warehouses, activeWarehouseId, activeCompanyId, company.defaultTaxRate],
  );

  const today = localISODate();
  const pnl = useMemo(
    () => buildIncomeStatement(entries, accounts, { from: company.fiscalYearStart, to: today }),
    [entries, accounts, company.fiscalYearStart, today],
  );
  const cashTotal = useMemo(() => {
    const bs = buildBalanceSheet(entries, accounts, today);
    const cashCodes = new Set(
      accounts.filter((a) => a.role === "cash" || a.role === "bank").map((a) => a.code),
    );
    return bs.assets.filter((a) => cashCodes.has(a.code)).reduce((s, a) => s + a.amount, 0);
  }, [entries, accounts, today]);
  const vat = useMemo(
    () =>
      buildVatReport(
        entries,
        accounts,
        { from: company.fiscalYearStart, to: today },
        company.defaultTaxRate ?? 0,
      ),
    [entries, accounts, company.fiscalYearStart, today, company.defaultTaxRate],
  );

  /* -------------------------- Local Q&A Handler -------------------------- */

  const askLocal = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (trimmed.includes("ضريبة") || trimmed.toLowerCase().includes("vat")) {
      setLocalMsgs((m) => [
        ...m,
        {
          q: trimmed,
          a: {
            title: "ملخص ضريبة القيمة المضافة (حساب 2103)",
            lines: [
              `ضريبة المخرجات للفترة الحالية: ${money(vat.outputVat)}.`,
              `التسويات / المدفوع للضريبة: ${money(vat.inputOrAdjustment)}.`,
              `صافي الضريبة المستحقة للفترة: ${money(vat.netVatPayable)}.`,
              `الرصيد التراكمي الختامي لحساب 2103: ${money(vat.closingVatBalance)}.`,
            ],
            source: `حساب 2103 من بداية السنة المالية ${company.fiscalYearStart}`,
          },
        },
      ]);
    } else {
      setLocalMsgs((m) => [
        ...m,
        { q: trimmed, a: answerQuestion(trimmed, entries, money, items) },
      ]);
    }
    setLocalText("");
  };

  /* ----------------------- AI Sales Agent Loop --------------------------- */

  const sendAgentPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || busy) return;

      if (!isOnline) {
        setAgentMsgs((prev) => [
          ...prev,
          {
            id: `u-${Date.now()}`,
            role: "user",
            text: prompt,
          },
          {
            id: `e-${Date.now() + 1}`,
            role: "error",
            text: "لا يوجد اتصال بالإنترنت حالياً. الوكيل الذكي يحتاج إنترنت بينما يعمل الاستعلام المحلي وباقي النظام المحاسبي دون اتصال.",
          },
        ]);
        setAgentText("");
        return;
      }

      setAgentText("");
      setBusy(true);
      setBusyStatus("جارٍ تحليل طلبك…");

      const userStep: InteractionStep = {
        type: "user_input",
        content: [{ type: "text", text: prompt }],
      };

      setAgentMsgs((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: prompt },
      ]);

      let conversationSteps: InteractionStep[] = [...historySteps, userStep];
      const toolsUsedThisTurn: string[] = [];
      const createdDraftIds: string[] = [];

      try {
        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const currentUser = auth.currentUser;
          if (!currentUser) {
            throw new Error("يجب تسجيل الدخول أولاً لاستخدام وكيل الذكاء الاصطناعي.");
          }

          let idToken = "";
          try {
            idToken = await currentUser.getIdToken();
          } catch {
            throw new Error(
              "تعذر التحقق من جلسة الدخول حالياً بسبب ضعف الاتصال بالإنترنت. أعد المحاولة أو استخدم الاستعلام المحلي.",
            );
          }

          const workerUrl = "https://mizan-ai-agent.abdallah1mohmmed2.workers.dev";
          const canTryLocalApi =
            typeof window !== "undefined" &&
            !["capacitor:", "ionic:", "file:"].includes(window.location.protocol) &&
            !(
              window.location.hostname === "localhost" &&
              window.location.port === ""
            ) &&
            !(
              window.location.hostname === "127.0.0.1" &&
              window.location.port === "3210"
            );

          const postAgent = async (url: string, headers: Record<string, string>) => {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), 25_000);
            try {
              return await fetch(url, {
                method: "POST",
                headers,
                body: JSON.stringify({ steps: conversationSteps }),
                signal: controller.signal,
              });
            } finally {
              window.clearTimeout(timer);
            }
          };

          let response: Response;
          try {
            response = await postAgent(workerUrl, {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            });
          } catch (fetchErr) {
            const isAbort =
              fetchErr instanceof Error &&
              (fetchErr.name === "AbortError" || fetchErr.name === "TimeoutError");
            if (!isAbort && canTryLocalApi) {
              try {
                response = await postAgent("/api/ai/agent", {
                  "Content-Type": "application/json",
                });
              } catch {
                throw new Error(
                  "تعذر الوصول إلى خادم الوكيل الذكي (فشل الاتصال بالشبكة). تحقق من الاتصال بالإنترنت أو جرّب شبكة أخرى، بينما يعمل الاستعلام المحلي دون إنترنت.",
                );
              }
            } else if (isAbort) {
              throw new Error(
                "انتهت مهلة الاتصال بخادم الوكيل الذكي بسبب بطء الشبكة. أعد المحاولة أو استخدم الاستعلام المحلي.",
              );
            } else {
              throw new Error(
                "تعذر الوصول إلى خادم الوكيل الذكي (فشل الاتصال بالشبكة). تحقق من سرعة الإنترنت؛ وإذا كانت شبكتك تحجب نطاق workers.dev فجرّب شبكة أخرى أو تفعيل VPN، بينما يعمل الاستعلام المحلي دون إنترنت.",
              );
            }
          }

          let payload: {
            ok?: boolean;
            error?: string;
            outputText?: string;
            steps?: InteractionStep[];
            functionCalls?: Array<{
              id: string;
              name: string;
              arguments?: Record<string, unknown>;
            }>;
          } = {};

          try {
            payload = (await response.json()) as typeof payload;
          } catch {
            throw new Error("تعذر قراءة استجابة خادم الوكيل. أعد المحاولة بعد لحظات.");
          }

          if (!response.ok || !payload.ok) {
            throw new Error(
              payload.error || "حدث خطأ أثناء الاتصال بوكيل المبيعات الذكي.",
            );
          }

          const returnedSteps = Array.isArray(payload.steps) ? payload.steps : [];
          conversationSteps = [...conversationSteps, ...returnedSteps];

          const calls = Array.isArray(payload.functionCalls)
            ? payload.functionCalls
            : [];

          if (calls.length === 0) {
            setHistorySteps(conversationSteps);
            setAgentMsgs((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text:
                  payload.outputText?.trim() ||
                  (createdDraftIds.length > 0
                    ? "تم تجهيز مسودة الفاتورة أدناه. يمكنك مراجعة الكميات والضغط على «اعتماد وترحيل»."
                    : "تمت معالجة الطلب."),
                toolsUsed:
                  toolsUsedThisTurn.length > 0
                    ? Array.from(new Set(toolsUsedThisTurn))
                    : undefined,
                draftIds: createdDraftIds.length > 0 ? createdDraftIds : undefined,
              },
            ]);
            return;
          }

          // Execute requested tool calls locally on client-side data (Local-First)
          const resultSteps: InteractionStep[] = [];
          for (const call of calls) {
            const label = TOOL_LABELS[call.name] ?? call.name;
            setBusyStatus(`${label}…`);
            toolsUsedThisTurn.push(label);

            const res = executeAgentToolCall(call.name, call.arguments, toolCtx);
            if (res.draftInvoice) {
              const draft = res.draftInvoice;
              createdDraftIds.push(draft.draftId);
              setDrafts((prev) => ({
                ...prev,
                [draft.draftId]: {
                  data: draft,
                  status: "draft",
                  error: null,
                },
              }));
            }

            resultSteps.push({
              type: "function_result",
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(res.output),
            });
          }

          conversationSteps = [...conversationSteps, ...resultSteps];
          setBusyStatus("جارٍ صياغة الرد…");
        }

        // Guard exit if model kept calling tools beyond MAX_TOOL_ROUNDS
        setHistorySteps(conversationSteps);
        setAgentMsgs((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text:
              createdDraftIds.length > 0
                ? "تم تجهيز مسودة الفاتورة أدناه. راجعها ثم اضغط «اعتماد وترحيل»."
                : "لم تكتمل العملية بعد عدة خطوات؛ يرجى توضيح اسم العميل والأصناف والكميات.",
            toolsUsed: Array.from(new Set(toolsUsedThisTurn)),
            draftIds: createdDraftIds.length > 0 ? createdDraftIds : undefined,
          },
        ]);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "تعذر تنفيذ طلب وكيل المبيعات حالياً.";
        setAgentMsgs((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "error",
            text: message,
            draftIds: createdDraftIds.length > 0 ? createdDraftIds : undefined,
          },
        ]);
      } finally {
        setBusy(false);
        setBusyStatus("");
      }
    },
    [busy, historySteps, isOnline, toolCtx],
  );

  /* ----------------------- Draft Card Mutations -------------------------- */

  const patchDraft = (
    draftId: string,
    updater: (current: DraftInvoiceData) => DraftInvoiceData,
  ) => {
    setDrafts((prev) => {
      const existing = prev[draftId];
      if (!existing || existing.status !== "draft") return prev;
      const updated = recalculateDraftInvoice(updater(existing.data), toolCtx);
      return {
        ...prev,
        [draftId]: { ...existing, data: updated, error: null },
      };
    });
  };

  const approveDraft = (draftId: string) => {
    const rec = drafts[draftId];
    if (!rec || rec.status !== "draft") return;
    const d = rec.data;

    if (!d.lines.length) {
      setDrafts((prev) => ({
        ...prev,
        [draftId]: { ...rec, error: "أضف صنفاً واحداً على الأقل قبل الاعتماد." },
      }));
      return;
    }
    if (d.paymentType === "credit" && !d.customerId) {
      setDrafts((prev) => ({
        ...prev,
        [draftId]: { ...rec, error: "البيع الآجل يتطلب تحديد عميل." },
      }));
      return;
    }

    setDrafts((prev) => ({
      ...prev,
      [draftId]: { ...rec, posting: true, error: null },
    }));

    const cart = d.lines.map((l) => ({
      itemCode: l.productCode,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
    }));

    // 1. If a POS shift is open, use checkoutPos so shift cash/credit totals stay synchronized.
    if (activeShift) {
      const res = checkoutPos({
        shiftId: activeShift.id,
        cart,
        discount: 0,
        taxRate: d.taxRate,
        paymentMode: d.paymentType,
        settlementAccount: defaultCashAccount,
        paidAmount: d.paymentType === "credit" ? d.paidAmount : undefined,
        partyId: d.customerId || undefined,
        date: localISODate(),
        contextDesc: "وكيل المبيعات الذكي",
      });
      if (!res.ok || !res.entry) {
        setDrafts((prev) => ({
          ...prev,
          [draftId]: {
            ...rec,
            posting: false,
            error: res.error || "تعذر ترحيل الفاتورة.",
          },
        }));
        return;
      }
      setDrafts((prev) => ({
        ...prev,
        [draftId]: {
          ...rec,
          status: "posted",
          posting: false,
          postedEntryNo: res.entry!.no,
          error: null,
        },
      }));
      toast("success", "تم ترحيل فاتورة البيع", `القيد رقم ${res.entry.no} بقيمة ${money(res.total ?? d.total)}`);
      return;
    }

    // 2. Otherwise build balanced sale journal entry directly and post via submitEntry.
    const planned = buildPosCheckoutPlan({
      cart,
      items,
      entries,
      warehouses,
      warehouseId: d.warehouseId,
      discount: 0,
      taxRate: d.taxRate,
      paymentMode: d.paymentType,
      settlementAccount: defaultCashAccount,
      paidAmount: d.paymentType === "credit" ? d.paidAmount : undefined,
      partyId: d.customerId || undefined,
    });
    if (!planned.ok) {
      setDrafts((prev) => ({
        ...prev,
        [draftId]: { ...rec, posting: false, error: planned.error },
      }));
      return;
    }

    const posted = submitEntry(
      {
        date: localISODate(),
        desc: `فاتورة بيع (${d.customerName}) [وكيل المبيعات الذكي]`,
        type: "sales",
        cur: company.baseCurrency,
        rate: 1,
        auto: true,
        lines: planned.plan.entryLines,
        document: {
          kind: "sale",
          partyId: d.customerId,
          partyName: d.customerName,
          paidAmount: planned.plan.paidAmount,
          dueAmount: planned.plan.dueAmount,
          settlementAccount: planned.plan.paidAmount > 0 ? defaultCashAccount : undefined,
          warehouseId: d.warehouseId,
          subtotal: planned.plan.subtotal,
          discountTotal: 0,
          taxRate: d.taxRate,
          taxAmount: planned.plan.taxAmount,
          lines: planned.plan.documentLines,
        },
      },
      "post",
    );

    if (!posted.ok || !posted.entry) {
      setDrafts((prev) => ({
        ...prev,
        [draftId]: {
          ...rec,
          posting: false,
          error: posted.errors[0] || "تعذر ترحيل الفاتورة في دفتر الأستاذ.",
        },
      }));
      return;
    }

    setDrafts((prev) => ({
      ...prev,
      [draftId]: {
        ...rec,
        status: "posted",
        posting: false,
        postedEntryNo: posted.entry!.no,
        error: null,
      },
    }));
    toast(
      "success",
      "تم اعتماد وترحيل الفاتورة",
      `القيد رقم ${posted.entry.no} · الإجمالي ${money(planned.plan.total)}`,
    );
  };

  const cancelDraft = (draftId: string) => {
    setDrafts((prev) => {
      const rec = prev[draftId];
      if (!rec || rec.status !== "draft") return prev;
      return {
        ...prev,
        [draftId]: { ...rec, status: "cancelled", error: null },
      };
    });
  };

  const clearCurrentConversation = () => {
    if (mode === "agent") {
      setAgentMsgs([]);
      setHistorySteps([]);
      setDrafts({});
    } else {
      setLocalMsgs([]);
    }
  };

  const hasMessages = mode === "agent" ? agentMsgs.length > 0 : localMsgs.length > 0;

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-24 lg:pb-2">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <nav className="mb-0.5 text-xs text-muted">
            الإدارة والنظام / <span className="font-bold text-ink">وكيل المبيعات والمساعد</span>
          </nav>
          <h1 className="text-xl font-extrabold text-ink md:text-2xl">
            {mode === "agent" ? "وكيل المبيعات الذكي" : "المساعد المحاسبي المحلي"}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {mode === "agent"
              ? `ينفّذ البحث وتجهيز الفواتير محلياً على بيانات «${company.name}» مع حساب الإجماليات برمجياً قبل الترحيل.`
              : `يجيب حصرياً من القيود المرحّلة داخل دفتر الأستاذ لشركة «${company.name}» دون اتصال خارجي.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="وضع المساعد"
            className="inline-flex rounded-lg border border-line bg-surface p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "agent"}
              onClick={() => setMode("agent")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                mode === "agent"
                  ? "bg-accent text-accent-ink"
                  : "text-ink-2 hover:bg-surface-2"
              }`}
            >
              <Sparkles size={14} /> وكيل المبيعات
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "local"}
              onClick={() => setMode("local")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                mode === "local"
                  ? "bg-accent text-accent-ink"
                  : "text-ink-2 hover:bg-surface-2"
              }`}
            >
              <ShieldCheck size={14} /> الاستعلام المحلي
            </button>
          </div>
          {hasMessages && (
            <Btn onClick={clearCurrentConversation} disabled={busy}>
              <Trash2 size={15} /> مسح المحادثة
            </Btn>
          )}
        </div>
      </header>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="text-xs text-muted">صافي المبيعات (السنة)</div>
          <div className="num mt-1 text-base font-extrabold text-ink">{money(pnl.netSales)}</div>
        </div>
        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="text-xs text-muted">صافي الربح (السنة)</div>
          <div className={`num mt-1 text-base font-extrabold ${pnl.netProfit >= 0 ? "text-ok" : "text-bad"}`}>
            {money(pnl.netProfit)}
          </div>
        </div>
        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="text-xs text-muted">النقدية والبنوك</div>
          <div className="num mt-1 text-base font-extrabold text-ink">{money(cashTotal)}</div>
        </div>
        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="text-xs text-muted">الضريبة المستحقة (2103)</div>
          <div className="num mt-1 text-base font-extrabold text-accent">{money(vat.closingVatBalance)}</div>
        </div>
      </div>

      {/* Offline warning banner for AI Sales Agent */}
      {mode === "agent" && !isOnline && (
        <div
          role="status"
          data-testid="agent-offline-banner"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900"
        >
          <WifiOff size={16} className="mt-0.5 shrink-0" />
          <div>
            أنت تعمل الآن دون اتصال بالإنترنت — وكيل المبيعات الذكي يحتاج اتصالاً بالشبكة، بينما يستمر الاستعلام المحلي وباقي النظام المحاسبي بالعمل طبيعياً داخل جهازك.
          </div>
        </div>
      )}

      {mode === "agent" ? (
        <Panel bodyClass="flex h-[54dvh] min-h-[360px] flex-col p-0 lg:h-[60dvh] lg:min-h-[420px]">
          <div className="flex items-start gap-2 border-b border-line bg-blue-soft px-4 py-2.5 text-xs text-ink">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" />
            <span>
              تُنفّذ عمليات البحث عن العملاء والأصناف وحساب الإجماليات محلياً داخل جهازك. لا يُرحّل أي قيد أو فاتورة قبل مراجعة بطاقة المسودة والضغط على «اعتماد وترحيل».
            </span>
          </div>

          <div className="scroll-thin flex-1 space-y-4 overflow-y-auto bg-paper p-4">
            {!agentMsgs.length && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Bot size={18} className="text-accent" />
                  اكتب أو أملِ طلب البيع باللهجة أو العربية، مثل:
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {QUICK_AGENT_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={busy}
                      onClick={() => sendAgentPrompt(p)}
                      className="rounded-lg border border-line bg-surface px-3.5 py-2.5 text-start text-xs font-bold text-ink transition-colors hover:border-accent hover:bg-blue-soft"
                    >
                      «{p}»
                    </button>
                  ))}
                </div>
                <div className="rounded-lg border border-dashed border-line bg-surface/60 p-3 text-[11.5px] leading-relaxed text-muted">
                  البيانات المتاحة محلياً الآن:{" "}
                  <strong className="num text-ink">
                    {parties.filter((p) => p.kind === "customer" && p.active !== false).length}
                  </strong>{" "}
                  عميل، و{" "}
                  <strong className="num text-ink">
                    {items.filter((i) => i.active !== false).length}
                  </strong>{" "}
                  صنف نشط، في مستودع «{warehouses.find((w) => w.id === activeWarehouseId)?.name ?? "المستودع الرئيسي"}».
                </div>
              </div>
            )}

            {agentMsgs.map((msg) => (
              <div key={msg.id} className="space-y-2.5">
                {msg.role === "user" && (
                  <div className="ms-auto w-fit max-w-[85%] rounded-xl bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink">
                    {msg.text}
                  </div>
                )}

                {msg.role === "assistant" && (
                  <div className="max-w-[96%] space-y-2.5">
                    <div className="rounded-xl border border-line bg-surface p-3.5 shadow-xs">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-ink">وكيل المبيعات</span>
                        <Badge tone="blue">تنفيذ محلي</Badge>
                        {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10.5px] text-muted">
                            <Wrench size={11} />
                            {msg.toolsUsed.join(" · ")}
                          </span>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                        {msg.text}
                      </p>
                    </div>
                  </div>
                )}

                {msg.role === "error" && (
                  <div className="flex max-w-[95%] items-start gap-2 rounded-xl border border-bad-border bg-bad-soft px-3.5 py-2.5 text-xs font-bold text-bad">
                    <AlertCircle size={16} className="mt-0.5 shrink-0" />
                    <span className="leading-relaxed">{msg.text}</span>
                  </div>
                )}

                {msg.draftIds?.map((draftId) => {
                  const rec = drafts[draftId];
                  if (!rec) return null;
                  return (
                    <DraftInvoiceCard
                      key={draftId}
                      draft={rec.data}
                      status={rec.status}
                      postedEntryNo={rec.postedEntryNo}
                      posting={rec.posting}
                      error={rec.error}
                      money={money}
                      onUpdateQuantity={(code, qty) =>
                        patchDraft(draftId, (cur) => ({
                          ...cur,
                          lines: cur.lines.map((l) =>
                            l.productCode === code ? { ...l, quantity: round2(qty) } : l,
                          ),
                        }))
                      }
                      onRemoveItem={(code) =>
                        patchDraft(draftId, (cur) => ({
                          ...cur,
                          lines: cur.lines.filter((l) => l.productCode !== code),
                        }))
                      }
                      onChangePaymentType={(paymentType) =>
                        patchDraft(draftId, (cur) => ({
                          ...cur,
                          paymentType,
                          paidAmount: paymentType === "credit" ? 0 : cur.total,
                        }))
                      }
                      onChangePaidAmount={(paidAmount) =>
                        patchDraft(draftId, (cur) => ({
                          ...cur,
                          paidAmount,
                        }))
                      }
                      onApprove={() => approveDraft(draftId)}
                      onCancel={() => cancelDraft(draftId)}
                    />
                  );
                })}
              </div>
            ))}

            {busy && (
              <div className="flex w-fit items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-bold text-muted shadow-xs">
                <Loader2 size={14} className="animate-spin text-accent" />
                <span>{busyStatus || "جارٍ التنفيذ…"}</span>
              </div>
            )}

            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendAgentPrompt(agentText);
            }}
            className="flex min-w-0 items-center gap-2 border-t border-line bg-surface p-2.5 sm:p-3"
          >
            <input
              value={agentText}
              onChange={(e) => setAgentText(e.target.value)}
              disabled={busy}
              aria-label="أمر بيع أو رسالة للوكيل"
              placeholder="مثال: محمد أحمد معه 2 عصير و3 حليب آجل…"
              className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none disabled:opacity-60"
            />
            <VoiceInputButton
              mode="append"
              title="إملاء الفاتورة صوتياً"
              onText={(t) => setAgentText((v) => (v.trim() ? `${v.trim()} ${t}` : t))}
            />
            <Btn type="submit" aria-label="إرسال" variant="primary" disabled={busy || !agentText.trim()} className="shrink-0 px-3">
              {busy ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Send size={16} className="-scale-x-100" />
              )}
              <span className="hidden sm:inline">إرسال</span>
            </Btn>
          </form>
        </Panel>
      ) : (
        <Panel bodyClass="flex h-[54dvh] min-h-[360px] flex-col p-0 lg:h-[58dvh] lg:min-h-[400px]">
          <div className="flex items-start gap-2 border-b border-line bg-blue-soft px-4 py-2.5 text-xs text-ink">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" />
            كل إجابة محسوبة برمجياً ومباشرة من قيود الأستاذ المرحّلة ومرفقة بمصدرها. يعمل دون إنترنت أو أي مفتاح API.
          </div>

          <div className="scroll-thin flex-1 space-y-4 overflow-y-auto bg-paper p-4">
            {!localMsgs.length && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Bot size={18} className="text-accent" /> اختر سؤالاً سريعاً أو اكتب سؤالك بالأسفل:
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[...ASSISTANT_QUESTIONS, "كم ضريبة القيمة المضافة المستحقة؟"].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => askLocal(q)}
                      className="rounded-lg border border-line bg-surface px-3.5 py-2.5 text-start text-sm font-semibold text-ink hover:border-accent hover:bg-blue-soft"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {localMsgs.map((m, i) => (
              <div key={i} className="space-y-2">
                <div className="ms-auto w-fit max-w-[85%] rounded-xl bg-accent px-3.5 py-2 text-sm text-accent-ink">
                  {m.q}
                </div>
                <div className="max-w-[95%] rounded-xl border border-line bg-surface p-4 shadow-sm">
                  <div className="mb-1.5 flex items-center gap-2">
                    <h3 className="text-sm font-extrabold text-ink">{m.a.title}</h3>
                    <Badge tone="blue">محلي موثق</Badge>
                  </div>
                  {m.a.lines.map((l, j) => (
                    <p key={j} className="mb-1 text-[13px] leading-relaxed text-ink">
                      {l}
                    </p>
                  ))}
                  {m.a.table && (
                    <div className="scroll-thin mt-2 overflow-x-auto rounded-md border border-line">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-surface-2">
                            {m.a.table.head.map((h) => (
                              <th key={h} className="px-2.5 py-1.5 text-start font-bold">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {m.a.table.rows.map((r, k) => (
                            <tr key={k} className="border-t border-line">
                              {r.map((c, n) => (
                                <td key={n} className="px-2.5 py-1.5">
                                  {c}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="mt-2 border-t border-line pt-1.5 text-[11px] text-muted">
                    المصدر: {m.a.source}
                  </p>
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askLocal(localText);
            }}
            className="flex min-w-0 items-center gap-2 border-t border-line bg-surface p-2.5 sm:p-3"
          >
            <input
              value={localText}
              onChange={(e) => setLocalText(e.target.value)}
              placeholder="اسأل عن المبيعات، الأرباح، النقدية، الذمم، أو الضريبة…"
              className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
            <VoiceInputButton
              mode="append"
              title="اسأل المساعد بالصوت"
              onText={(t) => setLocalText((v) => (v.trim() ? `${v.trim()} ${t}` : t))}
            />
            <Btn type="submit" aria-label="إرسال" variant="primary" className="shrink-0 px-3">
              <Send size={16} className="-scale-x-100" />
              <span className="hidden sm:inline">إرسال</span>
            </Btn>
          </form>
        </Panel>
      )}
    </div>
  );
}
