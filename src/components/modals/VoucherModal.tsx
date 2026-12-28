"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Printer, Save, Send } from "lucide-react";
import { useApp } from "../AppProvider";
import { ReceiptCameraButton } from "./quick/QuickWidgets";
import { Badge, Btn, ErrorList, Field, Modal, inputCls } from "../ui/ui";
import { VoucherPrintModal } from "../vouchers/VoucherPrintModal";
import { CURRENCIES, CUR_CODES, fmtMoney, fmtNum, localISODate, round2, type CurCode } from "@/lib/format";
import { tafqeet } from "@/lib/tafqeet";
import {
  buildVoucherJournalLines,
  computeCashBalanceInCur,
  computePartyBalanceByCurrency,
  getOpenInvoices,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type VoucherKind,
  type VoucherPreset,
} from "@/lib/voucher-utils";
import type { JEntry } from "@/lib/demo-data";

export function VoucherModal({
  kind,
  preset,
}: {
  kind: VoucherKind;
  preset?: VoucherPreset;
}) {
  const {
    entries,
    accounts,
    parties: allParties,
    submitEntry,
    updateDraft,
    deleteDraft,
    openModal,
    closeModal,
    toast,
    rates,
    money,
    storageReady,
    storageError,
    company,
  } = useApp();

  const isReceipt = kind === "receipt";
  const editEntry = preset?.editId
    ? entries.find((e) => e.id === preset.editId && e.status === "draft")
    : undefined;
  const dupEntry = preset?.duplicateFromId
    ? entries.find((e) => e.id === preset.duplicateFromId)
    : undefined;
  const seed = editEntry ?? dupEntry;
  const seedDoc = seed?.document;

  const cashAccounts = useMemo(
    () => accounts.filter((a) => a.leaf && (a.role === "cash" || a.role === "bank")),
    [accounts],
  );
  const counterAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.leaf &&
          a.role !== "cash" &&
          a.role !== "bank" &&
          a.role !== "ar" &&
          a.role !== "ap",
      ),
    [accounts],
  );

  const initialCur: CurCode = seed?.cur ?? preset?.cur ?? company.baseCurrency;
  const matchingCash =
    cashAccounts.find((a) => a.code === seedDoc?.settlementAccount) ??
    cashAccounts.find((a) => (a.cur ?? company.baseCurrency) === initialCur) ??
    cashAccounts[0];

  const [date, setDate] = useState(seed?.date ?? localISODate());
  const [targetMode, setTargetMode] = useState<"party" | "account">(
    seedDoc?.targetMode ?? "party",
  );
  const [partyId, setPartyId] = useState(seedDoc?.partyId ?? preset?.partyId ?? "");
  const [counterAcc, setCounterAcc] = useState(
    seedDoc?.targetAccountCode ?? counterAccounts.find((a) => a.code === (isReceipt ? "4201" : "5208"))?.code ?? counterAccounts[0]?.code ?? "",
  );
  const [cur, setCur] = useState<CurCode>(matchingCash?.cur ?? initialCur);
  const [cash, setCash] = useState(matchingCash?.code ?? "");
  const [rateStr, setRateStr] = useState(() => {
    const c = matchingCash?.cur ?? initialCur;
    if (seed && seed.cur === c) return String(seed.rate);
    if (preset?.rate && preset.cur === c) return String(preset.rate);
    return String(c === company.baseCurrency ? 1 : rates[c] ?? 1);
  });
  const [amount, setAmount] = useState(() => {
    if (seedDoc?.paidAmount) return String(seedDoc.paidAmount);
    if (preset?.amount && preset.amount > 0) return String(preset.amount);
    return "";
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    seedDoc?.paymentMethod ?? "cash",
  );
  const [refNo, setRefNo] = useState(seed?.refNo ?? "");
  const [attachment, setAttachment] = useState<string | null>(seed?.attachment ?? null);
  const [note, setNote] = useState(seedDoc?.note ?? seed?.desc ?? preset?.note ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [savedEntry, setSavedEntry] = useState<JEntry | null>(null);

  const cashAcc = cashAccounts.find((a) => a.code === cash);
  const rate = cur === company.baseCurrency ? 1 : Number(rateStr);
  const amt = amount.trim() === "" ? 0 : Number(amount);

  const parties = useMemo(
    () =>
      allParties.filter(
        (p) => p.kind === (isReceipt ? "customer" : "supplier") && p.active !== false,
      ),
    [allParties, isReceipt],
  );
  const selectedParty = parties.find((p) => p.id === partyId);
  const selectedCounter = counterAccounts.find((a) => a.code === counterAcc);

  // FX-accurate balances
  const cashBal = cashAcc
    ? computeCashBalanceInCur(entries, cashAcc.code, company.baseCurrency)
    : 0;
  const partyBal = useMemo(
    () =>
      partyId
        ? computePartyBalanceByCurrency(
            entries,
            partyId,
            isReceipt ? "customer" : "supplier",
          )
        : null,
    [entries, partyId, isReceipt],
  );

  const linkedInvoice = useMemo(() => {
    if (!preset?.invoiceId) return undefined;
    return getOpenInvoices(entries, { voucherKind: kind }).find(
      (i) => i.entry.id === preset.invoiceId,
    );
  }, [entries, kind, preset]);

  const partyOrigBal = partyBal?.byCurrency[cur] ?? 0;
  const overpayWarn =
    targetMode === "party" &&
    selectedParty &&
    amt > 0 &&
    Number.isFinite(amt) &&
    amt > partyOrigBal + 0.5
      ? `المبلغ أكبر من رصيد ${isReceipt ? "العميل" : "المورد"} بعملة ${CURRENCIES[cur].name}، وسيتحول الفائض إلى رصيد ${isReceipt ? "دائن للعميل" : "مدين على المورد"}.`
      : "";

  const handleCashChange = (code: string) => {
    setCash(code);
    const acc = cashAccounts.find((a) => a.code === code);
    const nextCur: CurCode = acc?.cur ?? cur;
    setCur(nextCur);
    setRateStr(String(nextCur === company.baseCurrency ? 1 : rates[nextCur] ?? 1));
  };

  const handleSave = (mode: "post" | "draft") => {
    const errs: string[] = [];
    const validDate =
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(`${date}T00:00:00Z`)) &&
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
    if (!validDate) errs.push("تاريخ السند غير صالح.");
    if (!cashAcc) errs.push("اختر صندوقاً أو بنكاً فرعياً صالحاً.");
    if (cashAcc?.cur && cashAcc.cur !== cur) {
      errs.push(`الحساب «${cashAcc.name}» مخصص لعملة ${cashAcc.cur}.`);
    }
    if (targetMode === "party" && !selectedParty) {
      errs.push(`يرجى اختيار ${isReceipt ? "عميل" : "مورد"} نشط.`);
    }
    if (targetMode === "account" && !selectedCounter) {
      errs.push("يرجى اختيار الحساب المقابل.");
    }
    if (!Number.isFinite(amt) || !(amt > 0)) {
      errs.push("يرجى إدخال مبلغ أكبر من صفر.");
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      errs.push("سعر الصرف يجب أن يكون رقماً موجباً.");
    }
    if (
      mode === "post" &&
      !isReceipt &&
      cashAcc &&
      Number.isFinite(amt) &&
      amt > cashBal + 0.000001
    ) {
      errs.push(
        `رصيد «${cashAcc.name}» (${fmtMoney(cashBal, cur)}) غير كافٍ لإتمام سند الصرف.`,
      );
    }
    if (errs.length) {
      setErrors(errs);
      return;
    }

    const targetName =
      targetMode === "party" ? selectedParty!.name : selectedCounter!.name;
    const defaultDesc = linkedInvoice
      ? `${isReceipt ? "سند قبض" : "سند صرف"} لتسوية الفاتورة ${linkedInvoice.entry.no} – ${targetName}`
      : `${isReceipt ? "سند قبض من" : "سند صرف إلى"} ${targetName}`;
    const descText = note.trim() || defaultDesc;

    const lines = buildVoucherJournalLines({
      kind,
      targetMode,
      settlementAccount: cashAcc!.code,
      partyId: targetMode === "party" ? partyId : undefined,
      counterAccount: targetMode === "account" ? counterAcc : undefined,
      amount: amt,
      memo: descText,
    });

    const allocated = linkedInvoice
      ? round2(Math.min(amt, linkedInvoice.remaining))
      : undefined;

    const payload = {
      date,
      desc: descText,
      type: kind,
      cur,
      rate,
      auto: !!linkedInvoice,
      refNo: refNo.trim() || undefined,
      attachment: attachment ?? undefined,
      lines,
      document: {
        kind,
        partyId: targetMode === "party" ? partyId : "",
        partyName: targetName,
        targetMode,
        targetAccountCode: targetMode === "account" ? counterAcc : undefined,
        targetAccountName: targetMode === "account" ? selectedCounter!.name : undefined,
        paymentMethod,
        paidAmount: round2(amt),
        dueAmount: linkedInvoice ? Math.max(0, round2(linkedInvoice.remaining - amt)) : 0,
        settlementAccount: cashAcc!.code,
        originalEntryId: linkedInvoice?.entry.id,
        allocatedAmount: allocated,
        allocations:
          linkedInvoice && allocated && allocated > 0
            ? [{ entryId: linkedInvoice.entry.id, entryNo: linkedInvoice.entry.no, amount: allocated }]
            : undefined,
        note: note.trim() || undefined,
        lines: [],
      },
    };

    const res = editEntry
      ? updateDraft(editEntry.id, payload, mode)
      : submitEntry(payload, mode);

    if (!res.ok) {
      setErrors(res.errors);
      return;
    }

    toast(
      "success",
      mode === "draft"
        ? "تم حفظ السند كمسودة"
        : `تم ترحيل ${isReceipt ? "سند القبض" : "سند الصرف"}`,
      `رقم السند ${res.entry!.no}`,
    );
    setSavedEntry(res.entry!);
  };

  if (savedEntry) {
    return (
      <VoucherPrintModal
        entry={savedEntry}
        onClose={() => {
          setSavedEntry(null);
          closeModal();
        }}
      />
    );
  }

  return (
    <Modal
      title={
        editEntry
          ? `تعديل مسودة ${isReceipt ? "سند قبض" : "سند صرف"} (${editEntry.no})`
          : isReceipt
            ? "سند قبض جديد"
            : "سند صرف جديد"
      }
      subtitle={
        linkedInvoice
          ? `تسوية الفاتورة ${linkedInvoice.entry.no} · المتبقي: ${fmtMoney(linkedInvoice.remaining, linkedInvoice.cur)}`
          : isReceipt
            ? "استلام مبلغ من عميل أو حساب عام – مع تفقيط وطباعة A4/80mm وQR"
            : "دفع مبلغ لمورد أو حساب عام – مع تفقيط وطباعة A4/80mm وQR"
      }
      size="lg"
      onClose={closeModal}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {editEntry && (
              <Btn
                variant="danger"
                size="sm"
                onClick={() => {
                  const r = deleteDraft(editEntry.id);
                  if (r.ok) {
                    toast("success", "تم حذف المسودة");
                    closeModal();
                  } else setErrors([r.error ?? "تعذر حذف المسودة."]);
                }}
              >
                حذف المسودة
              </Btn>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={closeModal}>إلغاء</Btn>
            <Btn
              variant="outline"
              onClick={() => handleSave("draft")}
              disabled={!storageReady || !!storageError}
            >
              <Save size={14} /> حفظ كمسودة
            </Btn>
            <Btn
              variant={isReceipt ? "success" : "primary"}
              onClick={() => handleSave("post")}
              disabled={!storageReady || !!storageError}
            >
              <Send size={14} /> حفظ وترحيل
            </Btn>
          </div>
        </div>
      }
    >
      <ErrorList errors={errors} />

      {/* Target Mode Toggle */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-line bg-paper p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTargetMode("party")}
            className={`rounded-md px-3 py-1.5 font-bold ${targetMode === "party" ? "bg-navy-900 text-white" : "text-muted hover:text-ink"}`}
          >
            {isReceipt ? "عميل" : "مورد"}
          </button>
          <button
            type="button"
            onClick={() => setTargetMode("account")}
            className={`rounded-md px-3 py-1.5 font-bold ${targetMode === "account" ? "bg-navy-900 text-white" : "text-muted hover:text-ink"}`}
          >
            حساب عام (مصروف / إيراد)
          </button>
        </div>
        {targetMode === "party" && (
          <Btn
            size="sm"
            variant="outline"
            onClick={() =>
              openModal({
                kind: "quick-account",
                defaultKind: isReceipt ? "customer" : "supplier",
                onCreated: (id) => setPartyId(id),
              })
            }
          >
            <Plus size={13} /> {isReceipt ? "عميل سريع" : "مورد سريع"}
          </Btn>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
        <Field label={isReceipt ? "الصندوق / البنك المستلِم" : "الصندوق / البنك الدافع"}>
          <select value={cash} onChange={(e) => handleCashChange(e.target.value)} className={inputCls}>
            {cashAccounts.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name} ({a.cur ?? company.baseCurrency})
              </option>
            ))}
          </select>
        </Field>

        {targetMode === "party" ? (
          <Field label={isReceipt ? "العميل" : "المورد"} className="sm:col-span-2">
            <select value={partyId} onChange={(e) => setPartyId(e.target.value)} className={inputCls}>
              <option value="">اختر…</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {partyBal && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>
                  الرصيد الأساسي: <b className="num text-navy-900">{money(partyBal.baseBalance)}</b>
                </span>
                {CUR_CODES.filter((c) => Math.abs(partyBal.byCurrency[c] ?? 0) > 0.005).map((c) => (
                  <Badge key={c} tone="blue">
                    {fmtMoney(partyBal.byCurrency[c] ?? 0, c)}
                  </Badge>
                ))}
              </div>
            )}
          </Field>
        ) : (
          <Field label="الحساب المقابل" className="sm:col-span-2">
            <select value={counterAcc} onChange={(e) => setCounterAcc(e.target.value)} className={inputCls}>
              {counterAccounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} – {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label={`المبلغ (${CURRENCIES[cur].name})`}>
          <input
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className={`${inputCls} num text-base font-bold`}
            autoFocus
          />
        </Field>
        <Field
          label="سعر الصرف المحفوظ"
          hint={
            cur === company.baseCurrency
              ? "العملة الأساسية الحالية"
              : `المكافئ: ${Number.isFinite(amt * rate) ? fmtNum(amt * rate) : "—"} ${CURRENCIES[company.baseCurrency].symbol}`
          }
        >
          <input
            type="number"
            min={0}
            step="any"
            value={cur === company.baseCurrency ? 1 : rateStr}
            disabled={cur === company.baseCurrency}
            onChange={(e) => setRateStr(e.target.value)}
            className={`${inputCls} num disabled:bg-slate-100`}
          />
        </Field>

        <Field label="طريقة الدفع">
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className={inputCls}
          >
            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="رقم المرجع / الشيك (اختياري)">
          <input
            value={refNo}
            onChange={(e) => setRefNo(e.target.value)}
            placeholder="CHK-2026-11"
            dir="ltr"
            className={`${inputCls} num`}
          />
        </Field>

        <Field label="البيان / ملاحظات" className="sm:col-span-2">
          <div className="flex gap-1.5">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="اختياري – يُولَّد بيان تلقائي إن تُرك فارغاً"
              className={inputCls}
            />
            <ReceiptCameraButton imageName={attachment} onPick={(n) => setAttachment(n)} />
          </div>
          {attachment && (
            <span className="mt-1 block text-[11px] font-bold text-ok">
              مرفق صورة السند: {attachment}
            </span>
          )}
        </Field>
      </div>

      {/* Live Tafqeet */}
      <div className="mt-3 rounded-lg border border-line bg-paper/70 px-3 py-2 text-xs">
        <span className="font-bold text-muted">التفقيط: </span>
        <span className="font-bold text-navy-900">{tafqeet(Number.isFinite(amt) ? amt : 0, cur)}</span>
      </div>

      {/* Live Cash Balance */}
      {cashAcc && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
          <span className="text-muted">
            رصيد {cashAcc.name} الحالي:{" "}
            <b className={`num ${cashBal < 0 ? "text-bad" : "text-navy-900"}`}>
              {fmtMoney(cashBal, cur)}
            </b>
          </span>
          <span className="inline-flex items-center gap-1 text-muted">
            <Printer size={12} /> تفتح معاينة الطباعة وواتساب تلقائياً بعد الحفظ
          </span>
        </div>
      )}

      {overpayWarn && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-warn-soft p-2.5 text-xs font-semibold text-warn">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          {overpayWarn}
        </p>
      )}
    </Modal>
  );
}
