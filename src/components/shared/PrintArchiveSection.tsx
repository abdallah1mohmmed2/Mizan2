"use client";

import { useEffect, useMemo, useState } from "react";
import { Archive, FileText, FlaskConical, Printer, RefreshCw, Search, Trash2, Truck } from "lucide-react";
import { Badge, Btn, Modal, inputCls, printModal } from "@/components/ui/ui";
import { fmtDate } from "@/lib/format";
import {
  PRINT_ARCHIVE_EVENT,
  PRINT_DOC_LABELS,
  filterArchivedPrintDocs,
  loadPrintArchive,
  markDocReprinted,
  removeArchivedPrintDoc,
  savePrintArchive,
  type ArchivedPrintDocument,
  type ArchiveSectorKey,
  type PrintDocKind,
} from "@/lib/print-archive";

interface Props {
  companyId: string;
  allowedKinds: PrintDocKind[];
  sectorFilter?: ArchiveSectorKey;
  title?: string;
  emptyHint?: string;
  compact?: boolean;
}

const KIND_TONES: Record<PrintDocKind, "green" | "blue" | "amber" | "gray"> = {
  rx: "green",
  lab: "blue",
  partial_delivery: "amber",
  kot: "gray",
  sector_doc: "blue",
};

function KindIcon({ kind }: { kind: PrintDocKind }) {
  if (kind === "rx") return <FileText size={13} className="text-emerald-600" />;
  if (kind === "lab") return <FlaskConical size={13} className="text-blue-600" />;
  if (kind === "partial_delivery") return <Truck size={13} className="text-amber-600" />;
  if (kind === "sector_doc") return <FileText size={13} className="text-blue-600" />;
  return <RefreshCw size={13} className="text-slate-600" />;
}

function summarizeDoc(doc: ArchivedPrintDocument): string {
  switch (doc.payload.kind) {
    case "rx":
      return doc.payload.data.items.map((i) => i.drug).join("، ").slice(0, 80);
    case "lab":
      return doc.payload.data.tests.map((t) => `${t.name}: ${t.result}`).join("، ").slice(0, 80);
    case "partial_delivery": {
      const d = doc.payload.data;
      return d.batchQty
        ? `${d.material} · دفعة مسلّمة: ${d.batchQty} ${d.unit} · متبقي: ${d.remainingQty} ${d.unit}`
        : `${d.material} · مسلّم: ${d.deliveredQty}/${d.totalQtyPaid} ${d.unit} (${d.completionPct}%)`;
    }
    case "kot":
      return `${doc.payload.data.channelAndRef} · ${doc.payload.data.items.map((i) => `${i.name} ×${i.quantity}`).join("، ")}`.slice(0, 90);
    case "sector_doc": {
      const s = doc.payload.data;
      const f = s.fields.slice(0, 3).map((x) => `${x.label}: ${x.value}`).join(" · ");
      return `${s.docTitle}${f ? ` — ${f}` : ""}`.slice(0, 100);
    }
  }
}

export function ArchivedDocPreviewBody({ doc }: { doc: ArchivedPrintDocument }) {
  if (doc.payload.kind === "rx") {
    const p = doc.payload.data;
    return (
      <div className="space-y-4 rounded-xl border border-line bg-white p-5 text-xs text-slate-900">
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
          <div>
            <div className="text-base font-black">{doc.companyName}</div>
            <div className="mt-0.5 text-[11px] text-slate-600">وصفة طبية رسمية — Rx (نسخة أرشيف {doc.refNo})</div>
          </div>
          <div className="text-left text-[11px] text-slate-600">
            <div>التاريخ: <span className="num font-bold">{fmtDate(doc.date)}</span></div>
            <div>الطبيب: <span className="font-bold">{p.doctorName}</span></div>
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2 font-bold">المريض: {p.patientName}</div>
        <div className="space-y-3">
          <div className="font-serif text-lg font-black text-emerald-700">Rx</div>
          <ul className="space-y-2.5">
            {p.items.map((it, i) => (
              <li key={i} className="border-b border-dashed border-slate-300 pb-2">
                <div className="text-sm font-black">{i + 1}. {it.drug}</div>
                <div className="mt-0.5 text-slate-700">{it.dose}</div>
              </li>
            ))}
          </ul>
          {p.notes && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <strong>توصيات:</strong> {p.notes}
            </div>
          )}
        </div>
        <div className="flex items-end justify-between pt-6 text-[11px] text-slate-600">
          <span>توقيع المختص / الطبيب: __________________</span>
          <span>ختم المنشأة</span>
        </div>
      </div>
    );
  }

  if (doc.payload.kind === "lab") {
    const p = doc.payload.data;
    return (
      <div className="space-y-4 rounded-xl border border-line bg-white p-5 text-xs text-slate-900">
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
          <div>
            <div className="text-base font-black">{doc.companyName}</div>
            <div className="mt-0.5 text-[11px] text-slate-600">تقرير نتائج مخبرية رسمي — Lab Report ({doc.refNo})</div>
          </div>
          <div className="text-left text-[11px] text-slate-600">
            <div>التاريخ: <span className="num font-bold">{fmtDate(doc.date)}</span></div>
            <div>الطبيب: <span className="font-bold">{p.doctorName}</span></div>
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 font-bold">
          <span>المريض: {p.patientName}</span>
          {p.phone && <span dir="ltr">{p.phone}</span>}
        </div>
        <table className="w-full border-collapse text-right">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100">
              <th className="p-2">الفحص</th>
              <th className="p-2">النتيجة</th>
              <th className="p-2">المعدل الطبيعي</th>
              <th className="p-2">التقييم</th>
            </tr>
          </thead>
          <tbody>
            {p.tests.map((t, i) => (
              <tr key={i} className="border-b border-slate-200">
                <td className="p-2 font-bold">{t.name}</td>
                <td className="num p-2 font-black">{t.result}</td>
                <td className="num p-2 text-slate-600">{t.refRange}</td>
                <td className="p-2"><Badge tone={t.flag === "طبيعي" ? "green" : "red"}>{t.flag}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-end justify-between pt-6 text-[11px] text-slate-600">
          <span>توقيع المختص / المختبر: __________________</span>
          <span>ختم المنشأة</span>
        </div>
      </div>
    );
  }

  if (doc.payload.kind === "partial_delivery") {
    const p = doc.payload.data;
    return (
      <div className="space-y-4 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
          <div>
            <div className="text-base font-black">{doc.companyName}</div>
            <div className="text-[11px] text-slate-600">سند تسليم دفعة جزئية — إسمنت / كري / مواد بناء</div>
          </div>
          <div className="text-left text-[11px]">
            <div>رقم الأرشيف: <span className="num font-black">{doc.refNo}</span></div>
            <div>مرجع الطلب: <span className="num font-bold">{p.orderId}</span></div>
            <div>التاريخ: <span className="num font-bold">{fmtDate(doc.date)}</span></div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
          <div>العميل: <strong>{p.customerName}</strong></div>
          <div>المادة: <strong>{p.material}</strong></div>
          {p.batchQty != null && p.batchQty > 0 && (
            <div className="col-span-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-extrabold text-amber-900">
              الدفعة المسلّمة في هذا السند: <span className="num">{p.batchQty} {p.unit}</span>
              {p.plateNo ? ` · رقم اللوحة/الناقل: ${p.plateNo}` : ""}
            </div>
          )}
          <div>إجمالي الكمية المدفوعة: <strong className="num">{p.totalQtyPaid} {p.unit}</strong></div>
          <div>إجمالي المسلّم حتى تاريخه: <strong className="num">{p.deliveredQty} {p.unit}</strong></div>
          <div>الرصيد المتبقي للعميل: <strong className="num text-amber-700">{p.remainingQty} {p.unit}</strong></div>
          <div>نسبة الإنجاز: <strong className="num">{p.completionPct}%</strong></div>
        </div>
        <div className="flex items-end justify-between pt-8 text-[11px] text-slate-600">
          <span>توقيع المستلم/السائق: ________________</span>
          <span>توقيع أمين المخزن: ________________</span>
        </div>
      </div>
    );
  }

  if (doc.payload.kind === "sector_doc") {
    const s = doc.payload.data;
    const hasParties = Boolean(s.partyRightLabel || s.partyLeftLabel);
    return (
      <div className="space-y-4 rounded-xl border border-slate-300 bg-white p-5 text-xs text-slate-900">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
          <div>
            <div className="text-base font-black text-slate-900">{doc.companyName}</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-800">{s.docTitle}</div>
            {s.subtitle && <div className="text-[11px] text-slate-500">{s.subtitle}</div>}
          </div>
          <div className="text-left text-[11px] text-slate-600 tabular-nums">
            <div>رقم المستند: <span className="num font-black text-slate-900">{doc.refNo}</span></div>
            <div>التاريخ: <span className="num font-bold text-slate-800">{fmtDate(doc.date)}</span></div>
          </div>
        </div>

        {hasParties ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-bold text-slate-500">{s.partyRightLabel || "الطرف الأول"}</div>
              <div className="mt-0.5 font-extrabold text-slate-900">{doc.companyName}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[10px] font-bold text-slate-500">{s.partyLeftLabel || "الطرف الثاني"}</div>
              <div className="mt-0.5 font-extrabold text-slate-900">{doc.subjectName}</div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-slate-50 px-3 py-2 font-extrabold">الطرف / المرجع: {doc.subjectName}</div>
        )}

        {s.fields.length > 0 && (
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
            {s.fields.map((f, i) => (
              <div key={i} className="flex items-baseline justify-between gap-2 border-b border-dashed border-slate-200 pb-1 text-[11px]">
                <span className="text-slate-600">{f.label}:</span>
                <strong className="num text-left text-slate-900">{f.value}</strong>
              </div>
            ))}
          </div>
        )}
        {s.rows && s.rows.length > 0 && (
          <table className="w-full border-collapse text-right text-[11px]">
            <thead>
              <tr className="border-b border-slate-400 bg-slate-100">
                <th className="p-2">{s.rowHeaders?.[0] ?? "البند"}</th>
                <th className="p-2">{s.rowHeaders?.[1] ?? "التفاصيل / الكمية"}</th>
                {s.rowHeaders?.[2] && <th className="p-2">{s.rowHeaders[2]}</th>}
                {s.rowHeaders?.[3] && <th className="p-2">{s.rowHeaders[3]}</th>}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r, i) => (
                <tr key={i} className="border-b border-slate-200">
                  <td className="p-2 font-bold">{r.col1}</td>
                  <td className="num p-2">{r.col2}</td>
                  {s.rowHeaders?.[2] && <td className="num p-2">{r.col3 ?? "—"}</td>}
                  {s.rowHeaders?.[3] && <td className="num p-2">{r.col4 ?? "—"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {s.totalValue && (
          <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-black text-slate-900">
            <span>{s.totalLabel || "الإجمالي"}</span>
            <span className="num text-sm tabular-nums">{s.totalValue}</span>
          </div>
        )}
        {s.clauses && s.clauses.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[11px] font-black text-slate-900">الشروط والأحكام المعتمدة</div>
            <ol className="list-decimal space-y-1 pr-4 text-[11px] leading-relaxed text-slate-700">
              {s.clauses.map((clause, idx) => (
                <li key={idx}>{clause}</li>
              ))}
            </ol>
          </div>
        )}
        {s.notes && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
            <strong>ملاحظات إضافية:</strong> {s.notes}
          </div>
        )}
        <div className="grid grid-cols-2 gap-6 pt-8 text-center text-[11px] text-slate-700">
          <div className="space-y-6">
            <div className="font-bold">{s.signatureRight || "توقيع المنشأة / الطرف الأول"}</div>
            <div className="mx-auto w-36 border-b border-slate-400" />
          </div>
          <div className="space-y-6">
            <div className="font-bold">{s.signatureLeft || "توقيع العميل / الطرف الثاني"}</div>
            <div className="mx-auto w-36 border-b border-slate-400" />
          </div>
        </div>
      </div>
    );
  }

  // KOT (strictly price-free)
  const k = doc.payload.data;
  return (
    <div className="mx-auto max-w-[260px] space-y-2.5 rounded-xl border-2 border-dashed border-slate-800 bg-white p-3.5 text-xs text-slate-900">
      <div className="border-b border-slate-400 pb-2 text-center">
        <div className="text-sm font-black">تذكرة تحضير مطبخ (إعادة طباعة)</div>
        <div className="text-[10px] font-bold text-slate-600">{k.ticketNo} · {k.timestamp}</div>
        <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
          <RefreshCw size={10} /> {k.channelAndRef}
        </div>
      </div>
      <div className="divide-y divide-dashed divide-slate-300">
        {k.items.map((it, i) => (
          <div key={i} className="flex items-center justify-between py-1.5 text-sm font-black">
            <span>{it.name}</span>
            <span className="num">{it.quantity} {it.unit}</span>
          </div>
        ))}
      </div>
      {k.note && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-[11px] font-bold text-amber-900">
          ملاحظة: {k.note}
        </div>
      )}
      <div className="pt-1 text-center text-[10px] text-slate-500">نسخة داخلية للمطبخ — بدون أسعار أو إجماليات</div>
    </div>
  );
}

export function PrintArchiveSection({ companyId, allowedKinds, sectorFilter, title, emptyHint, compact = false }: Props) {
  const [docs, setDocs] = useState<ArchivedPrintDocument[]>(() => loadPrintArchive(companyId));
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<PrintDocKind | "all">("all");
  const [previewDoc, setPreviewDoc] = useState<ArchivedPrintDocument | null>(null);

  useEffect(() => {
    const refresh = () => setDocs(loadPrintArchive(companyId));
    const t = window.setTimeout(refresh, 0);
    const onEvt = (e: Event) => {
      const detail = (e as CustomEvent<{ companyId?: string }>).detail;
      if (!detail?.companyId || detail.companyId === companyId) refresh();
    };
    window.addEventListener(PRINT_ARCHIVE_EVENT, onEvt);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener(PRINT_ARCHIVE_EVENT, onEvt);
    };
  }, [companyId]);

  const filtered = useMemo(
    () => filterArchivedPrintDocs(docs, { kinds: allowedKinds, kind: kindFilter, sector: sectorFilter, query }),
    [docs, allowedKinds, kindFilter, sectorFilter, query],
  );

  const handleReprint = (doc: ArchivedPrintDocument) => {
    const next = markDocReprinted(loadPrintArchive(companyId), doc.id);
    savePrintArchive(companyId, next);
    setDocs(next);
    const updated = next.find((d) => d.id === doc.id) ?? doc;
    setPreviewDoc(updated);
    window.setTimeout(() => printModal(doc.kind === "kot"), 60);
  };

  const handleDelete = (id: string) => {
    const next = removeArchivedPrintDoc(loadPrintArchive(companyId), id);
    savePrintArchive(companyId, next);
    setDocs(next);
    if (previewDoc?.id === id) setPreviewDoc(null);
  };

  return (
    <section className={compact ? "space-y-3" : "surface-card space-y-3 p-4 sm:p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Archive size={16} className="text-blue-600" />
          <h3 className="text-sm font-extrabold text-navy-900">
            {title || "أرشيف المستندات القابلة لإعادة الطباعة"}
          </h3>
          <Badge tone="blue">{filtered.length}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allowedKinds.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setKindFilter("all")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  kindFilter === "all" ? "bg-blue-600 text-white" : "border border-line bg-surface-2 text-sub"
                }`}
              >
                الكل
              </button>
              {allowedKinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    kindFilter === k ? "bg-blue-600 text-white" : "border border-line bg-surface-2 text-sub"
                  }`}
                >
                  {PRINT_DOC_LABELS[k]}
                </button>
              ))}
            </div>
          )}
          <div className="relative w-full sm:w-56">
            <Search size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث بالرقم أو الاسم..."
              className={`${inputCls} h-8 pr-8 text-xs`}
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
          {emptyHint || "لا توجد مستندات مؤرشفة بعد — سيُحفظ كل مستند تلقائياً هنا عند إصداره أو طباعته لإعادة طباعته في أي وقت."}
        </div>
      ) : (
        <div className="max-h-80 space-y-2 overflow-y-auto pl-0.5">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 p-2.5 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <KindIcon kind={doc.kind} />
                  <Badge tone={KIND_TONES[doc.kind]}>
                    {doc.payload.kind === "sector_doc" ? doc.payload.data.docTitle : PRINT_DOC_LABELS[doc.kind]}
                  </Badge>
                  <span className="num font-black text-accent">{doc.refNo}</span>
                  <span className="font-extrabold text-navy-900">{doc.subjectName}</span>
                  {doc.reprintCount > 0 && (
                    <Badge tone="gray">أُعيدت طباعتها {doc.reprintCount}×</Badge>
                  )}
                </div>
                <div className="truncate text-[11px] text-muted">
                  <span className="num">{fmtDate(doc.date)}</span> · {summarizeDoc(doc)}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Btn size="sm" onClick={() => setPreviewDoc(doc)}>
                  <Printer size={13} /> معاينة / إعادة طباعة
                </Btn>
                <button
                  type="button"
                  onClick={() => handleDelete(doc.id)}
                  title="حذف من الأرشيف"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-muted hover:border-red-300 hover:text-bad"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewDoc && (
        <Modal
          onClose={() => setPreviewDoc(null)}
          size={previewDoc.kind === "kot" ? "sm" : "md"}
          title={`${PRINT_DOC_LABELS[previewDoc.kind]} — ${previewDoc.refNo}`}
          footer={
            <>
              <Btn onClick={() => setPreviewDoc(null)}>إغلاق</Btn>
              <Btn variant="primary" onClick={() => handleReprint(previewDoc)}>
                <Printer size={14} /> طباعة الآن
              </Btn>
            </>
          }
        >
          <ArchivedDocPreviewBody doc={previewDoc} />
        </Modal>
      )}
    </section>
  );
}
