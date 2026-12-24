import type { JEntry, Party } from "./demo-data";
import { lineBase } from "./accounting";
import { round2, type CurCode } from "./format";
import type { PartyExtraMeta } from "./quick-forms-store";

export type PartyDebtStatus = "debit" | "credit" | "balanced";
export type PartySortMode = "debt-desc" | "recent" | "alpha";

export interface PartyCurrencyBucket {
  dr: number;
  cr: number;
  /** Signed accounting balance (dr - cr): > 0 means عليه, < 0 means له */
  net: number;
}

export interface PartyBalanceSnapshot {
  partyId: string;
  /** Per original currency balances */
  byCurrency: Record<string, PartyCurrencyBucket>;
  /** Total base-currency equivalent (dr - cr) */
  baseNet: number;
  baseDr: number;
  baseCr: number;
  /** Value used for display & sorting according to selectedCurrency ("ALL" uses baseNet) */
  displayNet: number;
  displayDr: number;
  displayCr: number;
  debtStatus: PartyDebtStatus;
  /** Currencies with non-zero balance other than the currently selected one */
  otherCurrencies: string[];
  lastMoveDate: string;
  daysSinceLastMove: number | null;
  /** 0..infinity ratio of current customer debt vs credit limit */
  creditRatio: number;
  creditAlert: "none" | "near" | "over";
}

function diffDaysIso(fromIso: string, toIso: string): number | null {
  if (!fromIso || !toIso) return null;
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function classifyDebtStatus(netDrCr: number): PartyDebtStatus {
  if (Math.abs(netDrCr) < 0.005) return "balanced";
  return netDrCr > 0 ? "debit" : "credit";
}

/**
 * Computes multi-currency balances, last movement age, and credit-limit alerts
 * for every party from posted journal entries (pure & deterministic).
 */
export function computePartyMetrics(
  parties: Party[],
  entries: JEntry[],
  todayIso: string,
  selectedCurrency: "ALL" | CurCode = "ALL",
): Map<string, PartyBalanceSnapshot> {
  const byParty = new Map<string, PartyBalanceSnapshot>();
  const partyMap = new Map<string, Party>();

  for (const p of parties) {
    partyMap.set(p.id, p);
    byParty.set(p.id, {
      partyId: p.id,
      byCurrency: {},
      baseNet: 0,
      baseDr: 0,
      baseCr: 0,
      displayNet: 0,
      displayDr: 0,
      displayCr: 0,
      debtStatus: "balanced",
      otherCurrencies: [],
      lastMoveDate: "",
      daysSinceLastMove: null,
      creditRatio: 0,
      creditAlert: "none",
    });
  }

  for (const e of entries) {
    if (e.status !== "posted" || e.reversedBy) continue;
    const touched = new Set<string>();

    for (const l of e.lines) {
      if (!l.party) continue;
      const party = partyMap.get(l.party);
      if (!party) continue;
      const acc = party.kind === "customer" ? "1121" : "2101";
      if (l.acc !== acc) continue;

      const snap = byParty.get(party.id)!;
      const base = lineBase(e, l);
      snap.baseDr = round2(snap.baseDr + base.dr);
      snap.baseCr = round2(snap.baseCr + base.cr);
      snap.baseNet = round2(snap.baseDr - snap.baseCr);

      const cur = e.cur;
      if (!snap.byCurrency[cur]) snap.byCurrency[cur] = { dr: 0, cr: 0, net: 0 };
      snap.byCurrency[cur].dr = round2(snap.byCurrency[cur].dr + l.dr);
      snap.byCurrency[cur].cr = round2(snap.byCurrency[cur].cr + l.cr);
      snap.byCurrency[cur].net = round2(snap.byCurrency[cur].dr - snap.byCurrency[cur].cr);

      touched.add(party.id);
    }

    if (e.document?.partyId && byParty.has(e.document.partyId)) {
      touched.add(e.document.partyId);
    }

    for (const pid of touched) {
      const snap = byParty.get(pid)!;
      if (!snap.lastMoveDate || e.date > snap.lastMoveDate) {
        snap.lastMoveDate = e.date;
      }
    }
  }

  for (const [pid, snap] of byParty) {
    const party = partyMap.get(pid)!;
    const activeCurs = Object.entries(snap.byCurrency)
      .filter(([, b]) => Math.abs(b.net) >= 0.005)
      .map(([code]) => code);

    if (selectedCurrency === "ALL") {
      snap.displayNet = snap.baseNet;
      snap.displayDr = snap.baseDr;
      snap.displayCr = snap.baseCr;
      snap.otherCurrencies = activeCurs.length > 1 ? activeCurs : [];
    } else {
      const bucket = snap.byCurrency[selectedCurrency];
      snap.displayNet = bucket ? bucket.net : 0;
      snap.displayDr = bucket ? bucket.dr : 0;
      snap.displayCr = bucket ? bucket.cr : 0;
      snap.otherCurrencies = activeCurs.filter((c) => c !== selectedCurrency);
    }

    snap.debtStatus = classifyDebtStatus(snap.displayNet);
    snap.daysSinceLastMove = snap.lastMoveDate ? diffDaysIso(snap.lastMoveDate, todayIso) : null;

    if (party.kind === "customer" && party.limit && party.limit > 0 && snap.baseNet > 0) {
      snap.creditRatio = snap.baseNet / party.limit;
      snap.creditAlert = snap.creditRatio >= 1 ? "over" : snap.creditRatio >= 0.8 ? "near" : "none";
    }
  }

  return byParty;
}

export interface PartyFilterOptions {
  kind: "all" | "customer" | "supplier";
  query: string;
  status: "all" | PartyDebtStatus;
  group: string;
  hideZero: boolean;
  sort: PartySortMode;
  showInactive?: boolean;
}

export function filterAndSortParties(
  parties: Party[],
  metrics: Map<string, PartyBalanceSnapshot>,
  extras: Record<string, PartyExtraMeta>,
  opts: PartyFilterOptions,
): Party[] {
  const q = opts.query.trim().toLowerCase();

  const list = parties.filter((p) => {
    if (!opts.showInactive && p.active === false) return false;
    if (opts.kind !== "all" && p.kind !== opts.kind) return false;

    const snap = metrics.get(p.id);
    if (!snap) return false;

    if (opts.hideZero && snap.debtStatus === "balanced") return false;
    if (opts.status !== "all" && snap.debtStatus !== opts.status) return false;

    const grp = (extras[p.id]?.groupName ?? "").trim();
    if (opts.group && grp !== opts.group) return false;

    if (q) {
      const hay = [p.name, p.phone, p.id, p.city, grp].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...list].sort((a, b) => {
    const ma = metrics.get(a.id);
    const mb = metrics.get(b.id);
    if (opts.sort === "debt-desc") {
      const diff = Math.abs(mb?.displayNet ?? 0) - Math.abs(ma?.displayNet ?? 0);
      if (Math.abs(diff) > 0.005) return diff;
    } else if (opts.sort === "recent") {
      const da = ma?.lastMoveDate ?? "";
      const db = mb?.lastMoveDate ?? "";
      if (db !== da) return db.localeCompare(da);
    }
    return a.name.localeCompare(b.name, "ar");
  });
}

export function summarizePartyTotals(
  filtered: Party[],
  metrics: Map<string, PartyBalanceSnapshot>,
): { totalDebit: number; totalCredit: number; netBalance: number } {
  let totalDebit = 0;
  let totalCredit = 0;
  for (const p of filtered) {
    const net = metrics.get(p.id)?.displayNet ?? 0;
    if (net > 0) totalDebit += net;
    else if (net < 0) totalCredit += Math.abs(net);
  }
  const td = round2(totalDebit);
  const tc = round2(totalCredit);
  return {
    totalDebit: td,
    totalCredit: tc,
    netBalance: round2(td - tc),
  };
}
