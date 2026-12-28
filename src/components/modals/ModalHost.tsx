"use client";

import { useApp } from "../AppProvider";
import { Modal } from "../ui/ui";
import { JournalEntryModal } from "./JournalEntryModal";
import { VoucherModal } from "./VoucherModal";
import { InvoiceModal } from "./InvoiceModal";
import { EntryDetailModal } from "./EntryDetailModal";
import { KpiDetailModal } from "./KpiDetailModal";
import { InvoicePreModal, QuotePreModal, ReturnPreModal, StockVoucherPreModal } from "./quick/PreActionModals";
import { CashBankTransferModal, FxExchangeModal, RemittanceModal, SimpleEntryModal } from "./quick/FinancialQuickModals";
import { NewCashBoxModal, NewCurrencyModal, NewMeteringModal, NewStocktakeModal, StatementLookupModal } from "./quick/QuickLookupSetupModals";
import { QuickAccountModal, QuickItemModal } from "./quick/QuickCreateModals";

const SHORTCUTS: [string, string][] = [
  ["Ctrl + K  أو  /", "البحث الشامل"],
  ["Alt + N", "قيد يومية جديد"],
  ["Alt + S", "فاتورة بيع جديدة"],
  ["Alt + P", "فاتورة شراء جديدة"],
  ["Alt + R", "سند قبض جديد"],
  ["Alt + V", "سند صرف جديد"],
  ["Alt + A", "فتح/إغلاق المساعد الذكي"],
  ["Alt + B", "طي/توسيع القائمة الجانبية"],
  ["Esc", "إغلاق النافذة الحالية"],
  ["?", "عرض هذه القائمة"],
];

export function ModalHost() {
  const { modals, closeModal } = useApp();
  if (modals.length === 0) return null;

  const renderModal = (m: (typeof modals)[number]) => {
    switch (m.kind) {
      case "journal": return <JournalEntryModal editId={m.editId} duplicateFromId={m.duplicateFromId} templateId={m.templateId} />;
      case "receipt": return <VoucherModal kind="receipt" preset={m.preset} />;
      case "payment": return <VoucherModal kind="payment" preset={m.preset} />;
      case "sale": return <InvoiceModal kind="sale" preset={m.preset} />;
      case "purchase": return <InvoiceModal kind="purchase" preset={m.preset} />;
      case "invoice-pre": return <InvoicePreModal initialOp={m.initialOp} initialPartyId={m.initialPartyId} />;
      case "return-pre": return <ReturnPreModal initialOp={m.initialOp} />;
      case "quote-pre": return <QuotePreModal kind={m.docKind} initialCustomerName={m.initialCustomerName} initialPartyId={m.initialPartyId} />;
      case "stock-voucher-pre": return <StockVoucherPreModal initialKind={m.initialKind} />;
      case "simple-entry": return <SimpleEntryModal />;
      case "remittance": return <RemittanceModal />;
      case "fx-exchange": return <FxExchangeModal />;
      case "cash-transfer": return <CashBankTransferModal />;
      case "statement-lookup": return <StatementLookupModal />;
      case "new-stocktake": return <NewStocktakeModal />;
      case "new-cashbox": return <NewCashBoxModal />;
      case "new-currency": return <NewCurrencyModal />;
      case "new-metering": return <NewMeteringModal />;
      case "quick-account": return <QuickAccountModal defaultKind={m.defaultKind} onCreated={m.onCreated} />;
      case "quick-item": return <QuickItemModal initialBarcode={m.initialBarcode} onCreated={m.onCreated} />;
      case "entry": return <EntryDetailModal id={m.id} />;
      case "kpi": return <KpiDetailModal kpi={m.key} period={m.period} />;
      case "shortcuts":
        return (
          <Modal title="اختصارات لوحة المفاتيح" subtitle="تعمل مع أي لغة إدخال" size="sm" onClose={closeModal}>
            <ul className="divide-y divide-line">
              {SHORTCUTS.map(([k, d]) => (
                <li key={k} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-semibold text-navy-900">{d}</span>
                  <kbd dir="ltr" className="rounded border border-line bg-slate-50 px-2 py-0.5 text-xs text-navy-800">{k}</kbd>
                </li>
              ))}
            </ul>
          </Modal>
        );
    }
  };

  return (
    <>
      {modals.map((m, idx) => {
        const isTop = idx === modals.length - 1;
        return (
          <div key={`${idx}-${m.kind}`} className={isTop ? undefined : "hidden"} aria-hidden={!isTop}>
            {renderModal(m)}
          </div>
        );
      })}
    </>
  );
}
