import type { KitchenTicketPayload } from "./sector-deep-links";

export type PrintDocKind = "rx" | "lab" | "partial_delivery" | "kot" | "sector_doc";

export type ArchiveSectorKey =
  | "retail"
  | "stations"
  | "auto"
  | "fashion"
  | "tech"
  | "furniture"
  | "agri"
  | "services"
  | "construction"
  | "health";

export interface SectorDocPrintPayload {
  sector: ArchiveSectorKey;
  docTitle: string;
  subtitle?: string;
  fields: { label: string; value: string }[];
  rows?: { col1: string; col2: string; col3?: string; col4?: string }[];
  rowHeaders?: [string, string, string?, string?];
  clauses?: string[];
  totalLabel?: string;
  totalValue?: string;
  notes?: string;
  partyRightLabel?: string;
  partyLeftLabel?: string;
  signatureLeft?: string;
  signatureRight?: string;
}

export interface RxPrintPayload {
  patientName: string;
  doctorName: string;
  notes: string;
  items: { drug: string; dose: string }[];
}

export interface LabPrintPayload {
  patientName: string;
  phone: string;
  doctorName: string;
  tests: { name: string; result: string; refRange: string; flag: string }[];
}

export interface PartialDeliveryPrintPayload {
  orderId: string;
  customerName: string;
  material: string;
  unit: string;
  totalQtyPaid: number;
  deliveredQty: number;
  remainingQty: number;
  completionPct: number;
  batchQty?: number;
  plateNo?: string;
}

export type ArchivedPrintPayload =
  | { kind: "rx"; data: RxPrintPayload }
  | { kind: "lab"; data: LabPrintPayload }
  | { kind: "partial_delivery"; data: PartialDeliveryPrintPayload }
  | { kind: "kot"; data: KitchenTicketPayload }
  | { kind: "sector_doc"; data: SectorDocPrintPayload };

export interface ArchivedPrintDocument {
  id: string;
  kind: PrintDocKind;
  refNo: string;
  dedupeKey?: string;
  subjectName: string;
  date: string;
  createdAt: string;
  companyName: string;
  reprintCount: number;
  lastReprintedAt?: string;
  payload: ArchivedPrintPayload;
}

export const PRINT_DOC_LABELS: Record<PrintDocKind, string> = {
  rx: "روشتة طبية",
  lab: "تقرير تحاليل",
  partial_delivery: "سند تسليم جزئي",
  kot: "تذكرة مطبخ (KOT)",
  sector_doc: "سند تشغيلي رسمي",
};

const SECTOR_PREFIXES: Record<ArchiveSectorKey, string> = {
  retail: "RTL",
  stations: "STN",
  auto: "AUT",
  fashion: "FSH",
  tech: "TCH",
  furniture: "FRN",
  agri: "AGR",
  services: "SRV",
  construction: "CNS",
  health: "HLT",
};

export const PRINT_ARCHIVE_MAX_ITEMS = 300;
export const PRINT_ARCHIVE_EVENT = "mizan:print-archive-updated";

function storageKey(companyId: string): string {
  return `mizan-print-archive:${companyId || "default"}`;
}

function buildAutoRefNo(
  kind: PrintDocKind,
  existing: ArchivedPrintDocument[],
  sector?: ArchiveSectorKey,
): string {
  const prefix =
    kind === "rx"
      ? "RX"
      : kind === "lab"
        ? "LAB"
        : kind === "partial_delivery"
          ? "DLV"
          : kind === "kot"
            ? "KOT"
            : sector
              ? SECTOR_PREFIXES[sector]
              : "DOC";
  const count = existing.filter((d) =>
    kind === "sector_doc" && sector
      ? d.payload.kind === "sector_doc" && d.payload.data.sector === sector
      : d.kind === kind,
  ).length + 1;
  return `${prefix}-${String(count).padStart(4, "0")}`;
}

export function createArchivedPrintDoc(
  input: {
    kind: PrintDocKind;
    refNo?: string;
    dedupeKey?: string;
    subjectName: string;
    date: string;
    companyName: string;
    payload: ArchivedPrintPayload;
    createdAt?: string;
    reprintCount?: number;
  },
  existing: ArchivedPrintDocument[],
): { docs: ArchivedPrintDocument[]; doc: ArchivedPrintDocument } {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const cleanSubject = input.subjectName.trim() || "غير محدد";
  const cleanDedupe = input.dedupeKey?.trim() || undefined;

  if (cleanDedupe) {
    const idx = existing.findIndex((d) => d.kind === input.kind && d.dedupeKey === cleanDedupe);
    if (idx >= 0) {
      const prev = existing[idx];
      const updated: ArchivedPrintDocument = {
        ...prev,
        refNo: input.refNo?.trim() || prev.refNo,
        subjectName: cleanSubject,
        date: input.date,
        companyName: input.companyName,
        payload: input.payload,
      };
      const rest = existing.filter((_, i) => i !== idx);
      return { docs: [updated, ...rest].slice(0, PRINT_ARCHIVE_MAX_ITEMS), doc: updated };
    }
  }

  const refSector = input.payload.kind === "sector_doc" ? input.payload.data.sector : undefined;
  const id = `PR-${input.kind.toUpperCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const doc: ArchivedPrintDocument = {
    id,
    kind: input.kind,
    refNo: input.refNo?.trim() || buildAutoRefNo(input.kind, existing, refSector),
    dedupeKey: cleanDedupe,
    subjectName: cleanSubject,
    date: input.date,
    createdAt,
    companyName: input.companyName,
    reprintCount: input.reprintCount ?? 0,
    payload: input.payload,
  };
  return {
    docs: [doc, ...existing].slice(0, PRINT_ARCHIVE_MAX_ITEMS),
    doc,
  };
}

export function markDocReprinted(
  docs: ArchivedPrintDocument[],
  id: string,
  isoNow = new Date().toISOString(),
): ArchivedPrintDocument[] {
  return docs.map((d) =>
    d.id === id
      ? {
          ...d,
          reprintCount: (d.reprintCount || 0) + 1,
          lastReprintedAt: isoNow,
        }
      : d,
  );
}

export function removeArchivedPrintDoc(
  docs: ArchivedPrintDocument[],
  id: string,
): ArchivedPrintDocument[] {
  return docs.filter((d) => d.id !== id);
}

function payloadSearchText(payload: ArchivedPrintPayload): string {
  switch (payload.kind) {
    case "rx":
      return [
        payload.data.patientName,
        payload.data.doctorName,
        payload.data.notes,
        ...payload.data.items.map((i) => `${i.drug} ${i.dose}`),
      ].join(" ");
    case "lab":
      return [
        payload.data.patientName,
        payload.data.phone,
        payload.data.doctorName,
        ...payload.data.tests.map((t) => `${t.name} ${t.result} ${t.flag}`),
      ].join(" ");
    case "partial_delivery":
      return [
        payload.data.orderId,
        payload.data.customerName,
        payload.data.material,
        payload.data.plateNo ?? "",
      ].join(" ");
    case "kot":
      return [
        payload.data.ticketNo,
        payload.data.channelAndRef,
        payload.data.note,
        ...payload.data.items.map((i) => i.name),
      ].join(" ");
    case "sector_doc":
      return [
        payload.data.docTitle,
        payload.data.subtitle ?? "",
        payload.data.notes ?? "",
        ...(payload.data.clauses ?? []),
        ...payload.data.fields.map((f) => `${f.label} ${f.value}`),
        ...(payload.data.rows ?? []).map((r) => `${r.col1} ${r.col2} ${r.col3 ?? ""} ${r.col4 ?? ""}`),
      ].join(" ");
  }
}

export function filterArchivedPrintDocs(
  docs: ArchivedPrintDocument[],
  filter: {
    kinds?: PrintDocKind[];
    kind?: PrintDocKind | "all";
    sector?: ArchiveSectorKey;
    query?: string;
  },
): ArchivedPrintDocument[] {
  const allowed = filter.kinds ? new Set(filter.kinds) : null;
  const q = (filter.query ?? "").trim().toLowerCase();
  return docs.filter((d) => {
    if (allowed && !allowed.has(d.kind)) return false;
    if (filter.kind && filter.kind !== "all" && d.kind !== filter.kind) return false;
    if (filter.sector) {
      if (d.payload.kind !== "sector_doc" || d.payload.data.sector !== filter.sector) return false;
    }
    if (!q) return true;
    const label = d.payload.kind === "sector_doc" ? d.payload.data.docTitle : PRINT_DOC_LABELS[d.kind];
    const hay = `${d.refNo} ${d.subjectName} ${d.date} ${label} ${payloadSearchText(d.payload)}`.toLowerCase();
    return hay.includes(q);
  });
}

export function loadPrintArchive(companyId: string): ArchivedPrintDocument[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(companyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ArchivedPrintDocument[]) : [];
  } catch {
    return [];
  }
}

export function savePrintArchive(companyId: string, docs: ArchivedPrintDocument[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(companyId),
      JSON.stringify(docs.slice(0, PRINT_ARCHIVE_MAX_ITEMS)),
    );
    window.dispatchEvent(new CustomEvent(PRINT_ARCHIVE_EVENT, { detail: { companyId } }));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function appendPrintArchiveEntry(
  companyId: string,
  input: Parameters<typeof createArchivedPrintDoc>[0],
): ArchivedPrintDocument {
  const existing = loadPrintArchive(companyId);
  const { docs, doc } = createArchivedPrintDoc(input, existing);
  savePrintArchive(companyId, docs);
  return doc;
}

export function incrementPrintArchiveReprint(companyId: string, id: string): ArchivedPrintDocument[] {
  const existing = loadPrintArchive(companyId);
  const next = markDocReprinted(existing, id);
  savePrintArchive(companyId, next);
  return next;
}

/** One-line helper to archive an official printable sector document (contract, slip, warranty, job card, etc.). */
export function archiveSectorDoc(
  companyId: string,
  input: {
    companyName: string;
    date: string;
    subjectName: string;
    refNo?: string;
    dedupeKey?: string;
    data: SectorDocPrintPayload;
  },
): ArchivedPrintDocument {
  return appendPrintArchiveEntry(companyId, {
    kind: "sector_doc",
    refNo: input.refNo,
    dedupeKey: input.dedupeKey,
    subjectName: input.subjectName,
    date: input.date,
    companyName: input.companyName,
    payload: { kind: "sector_doc", data: input.data },
  });
}
