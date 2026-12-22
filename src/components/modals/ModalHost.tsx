"use client";

import { useApp } from "../AppProvider";
import { Modal } from "../ui/ui";
import { JournalEntryModal } from "./JournalEntryModal";
import { VoucherModal } from "./VoucherModal";
import { InvoiceModal } from "./InvoiceModal";
import { EntryDetailModal } from "./EntryDetailModal";
import { KpiDetailModal } from "./KpiDetailModal";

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
  const m = modals[modals.length - 1];
  if (!m) return null;
  switch (m.kind) {
    case "journal": return <JournalEntryModal />;
    case "receipt": return <VoucherModal kind="receipt" />;
    case "payment": return <VoucherModal kind="payment" />;
    case "sale": return <InvoiceModal kind="sale" />;
    case "purchase": return <InvoiceModal kind="purchase" />;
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
}
