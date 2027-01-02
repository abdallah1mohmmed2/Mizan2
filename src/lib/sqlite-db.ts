import initSqlJs, { type Database, type SqlValue } from "sql.js";
import {
  ALL_BUSINESS_PROFILE_LIST,
  BUSINESS_SECTOR_LIST,
  type BusinessSectorId,
} from "./business-profiles";
import {
  activityDbScopeId,
  activityStorageKey,
  loadActivityScopesRegistry,
  normalizeActivityId,
  parseActivityDbScopeId,
  resolveItemActivityId,
} from "./activity-isolation";
import { ALL_ITEMS, NAV } from "./nav";
import {
  ACCOUNTS,
  PARTIES,
  DEFAULT_WAREHOUSES,
  ITEMS,
} from "./demo-data";
import {
  readCompaniesRegistry,
  readCurrencyMigrationAudit,
  readLocalSnapshot,
  type LocalSnapshot,
} from "./local-store";
import {
  SECTOR_OPS_TABLE_MAP,
  SECTOR_PRO_STORAGE_PREFIX,
  SQLITE_DDL,
  SQLITE_SCHEMA_VERSION,
  SQLITE_TABLES_META,
} from "./sqlite-schema";
import {
  getSqliteSchemaVersion,
  prepareSqliteForExport,
  runSqliteMigrations,
  runWalCheckpointTruncate,
  setSqliteSchemaVersion,
  validateSqliteFileBytes,
  type PreparedSqliteExport,
  type SqliteMigrationReport,
} from "./sqlite-migrations";

/** Explicit companion Pro suite localStorage key prefixes included in SQLite aggregation. */
export const PRO_STORE_STORAGE_KEYS: Readonly<Partial<Record<BusinessSectorId, string>>> = {
  retail_food: "mizan-retail-cycle:",
  health_medical: "mizan-medical-pro:",
  stations_energy_water: "mizan-stations-pro:",
  construction_workshops: "mizan-construction-pro:",
  ...SECTOR_PRO_STORAGE_PREFIX,
};

function readProStoreRaw(
  storage: SyncStorageLike | null,
  sectorId: BusinessSectorId,
  scopeId: string,
  baseWsId: string,
  effectiveActId: string,
): string | null {
  if (!storage) return null;
  const prefix = PRO_STORE_STORAGE_KEYS[sectorId];
  if (!prefix) return null;
  const barePrefix = prefix.replace(/:$/, "");
  const candidates = [
    `${prefix}${scopeId}`,
    activityStorageKey(barePrefix, scopeId, effectiveActId),
    ...(baseWsId !== scopeId ? [`${prefix}${baseWsId}`] : []),
  ];
  for (const key of candidates) {
    const val = storage.getItem(key);
    if (val) return val;
  }
  return null;
}

const SQLITE_IDB_NAME = "mizan-sqlite-store";
const SQLITE_IDB_STORE = "databases";
const SQLITE_IDB_KEY = "mizan-main-sqlite";

export interface SqlQueryResult {
  columns: string[];
  rows: SqlValue[][];
  rowCount: number;
  durationMs: number;
}

export interface TableRowSummary {
  name: string;
  rowCount: number;
}

export interface SqliteDbStatus {
  tableCount: number;
  sectorCount: number;
  activityCount: number;
  moduleCount: number;
  totalRows: number;
  byteSize: number;
  integrity: string;
  schemaVersion: number;
  journalMode: string;
  tables: TableRowSummary[];
  syncedAt: string;
}

let sqlPromise: ReturnType<typeof initSqlJs> | null = null;

export async function getSqlJs() {
  if (!sqlPromise) {
    const isBrowser = typeof window !== "undefined";
    sqlPromise = initSqlJs(
      isBrowser
        ? { locateFile: () => "/sql-wasm.wasm" }
        : undefined,
    );
  }
  return sqlPromise;
}

export async function createEmptySqliteDb(): Promise<Database> {
  const SQL = await getSqlJs();
  const db = new SQL.Database();
  db.run(SQLITE_DDL);
  setSqliteSchemaVersion(db, SQLITE_SCHEMA_VERSION);
  return db;
}

export function runReadOnlyQuery(db: Database, rawSql: string): SqlQueryResult {
  const cleaned = rawSql.trim().replace(/;+\s*$/, "");
  if (!cleaned) {
    throw new Error("أدخل استعلام SQL أولاً.");
  }
  const firstToken = cleaned.split(/\s+/)[0]?.toUpperCase() ?? "";
  if (!["SELECT", "PRAGMA", "WITH", "EXPLAIN"].includes(firstToken)) {
    throw new Error("لأمان البيانات، يسمح محرر العرض باستعلامات القراءة فقط (SELECT / PRAGMA / WITH / EXPLAIN).");
  }
  if (cleaned.includes(";")) {
    throw new Error("يرجى تنفيذ استعلام واحد في كل مرة.");
  }
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const res = db.exec(cleaned);
  const durationMs = Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 100) / 100;
  if (res.length === 0) {
    return { columns: [], rows: [], rowCount: 0, durationMs };
  }
  return {
    columns: res[0].columns,
    rows: res[0].values,
    rowCount: res[0].values.length,
    durationMs,
  };
}

export function getTableRowCount(db: Database, tableName: string): number {
  const known = SQLITE_TABLES_META.some((t) => t.name === tableName);
  if (!known) return 0;
  const res = db.exec(`SELECT COUNT(*) FROM "${tableName}"`);
  const val = res[0]?.values?.[0]?.[0];
  return typeof val === "number" ? val : 0;
}

export function getDbStatus(db: Database, syncedAt = new Date().toISOString()): SqliteDbStatus {
  const tableRes = db.exec(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`);
  const actualNames = new Set((tableRes[0]?.values ?? []).map((r) => String(r[0])));
  const tables: TableRowSummary[] = SQLITE_TABLES_META.map((m) => ({
    name: m.name,
    rowCount: actualNames.has(m.name) ? getTableRowCount(db, m.name) : 0,
  }));
  const totalRows = tables.reduce((s, t) => s + t.rowCount, 0);
  const integrityRes = db.exec("PRAGMA integrity_check");
  const integrity = String(integrityRes[0]?.values?.[0]?.[0] ?? "unknown");
  const schemaVersion = getSqliteSchemaVersion(db);
  let journalMode = "memory";
  try {
    const jm = db.exec("PRAGMA journal_mode;")?.[0]?.values?.[0]?.[0];
    if (typeof jm === "string" && jm) journalMode = jm.toLowerCase();
  } catch {
    journalMode = "unknown";
  }
  const bytes = db.export();
  return {
    tableCount: actualNames.size,
    sectorCount: getTableRowCount(db, "sectors_catalog"),
    activityCount: getTableRowCount(db, "activities_catalog"),
    moduleCount: getTableRowCount(db, "modules_catalog"),
    totalRows,
    byteSize: bytes.byteLength,
    integrity,
    schemaVersion,
    journalMode,
    tables,
    syncedAt,
  };
}

const MODULE_PRIMARY_TABLES: Record<string, string> = {
  "": "journal_entries,accounts,items,parties",
  reports: "journal_entries,journal_lines,accounts",
  assistant: "journal_entries,journal_lines,parties,items",
  pos: "pos_shifts,pos_parked_carts,pos_receipts,items",
  sales: "journal_entries,journal_lines,parties,items",
  quotes: "quotes,parties,items",
  returns: "journal_entries,journal_lines,items",
  parties: "parties,journal_lines",
  purchases: "journal_entries,journal_lines,parties,items",
  inventory: "warehouses,warehouse_stocks,items",
  items: "items,item_categories,unit_catalog",
  "audit-tools": "stocktakes,items,currencies_meta",
  manufacturing: "manufacturing_boms,production_orders,items",
  metering: "metering_accounts,metering_invoices",
  "retail-ops": "ops_retail_food,ops_records",
  "health-ops": "ops_health_medical,ops_records",
  "hospitality-ops": "ops_hospitality,ops_records",
  "stations-ops": "ops_stations_energy,ops_records",
  "construction-ops": "ops_construction,ops_records",
  "auto-ops": "ops_auto_transport,ops_records",
  "fashion-ops": "ops_fashion_personal,ops_records",
  "tech-ops": "ops_tech_media,ops_records",
  "furniture-ops": "ops_furniture_appliances,ops_records",
  "agri-ops": "ops_agriculture,ops_records",
  "services-ops": "ops_general_services,ops_records",
  journal: "journal_entries,journal_lines,journal_templates,journal_recurring_rules",
  transfers: "journal_entries,journal_lines",
  vouchers: "journal_entries,journal_lines,parties",
  "cash-banks": "accounts,journal_lines",
  accounts: "accounts",
  currencies: "currencies_meta,companies",
  "cost-centers": "cost_centers,journal_lines",
  "opening-balances": "journal_entries,journal_lines,items",
  payroll: "employees,payroll_runs",
  "fixed-assets": "fixed_assets",
  company: "companies",
  branches: "companies,branches",
  users: "local_users",
  audit: "audit_logs",
  backup: "companies,app_preferences",
  database: "sectors_catalog,activities_catalog,modules_catalog,ops_records",
  import: "accounts,parties,items",
  cloud: "companies,app_preferences",
  settings: "app_preferences",
  trash: "trash_items",
};

function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function extractRecordTitle(item: Record<string, unknown>, fallback: string): string {
  for (const key of ["name", "title", "sheetNo", "ticketNo", "plateNo", "unitName", "guardianName", "customerName", "patientName", "cycleName", "orderNo", "code", "id"]) {
    const v = item[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return fallback;
}

function extractRecordAmount(item: Record<string, unknown>): number {
  for (const key of ["total", "amount", "price", "rentAmount", "askingPrice", "grossSales", "unitPrice", "fee", "feePerStudent", "basePrice", "cost"]) {
    const v = item[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return 0;
}

function extractRecordDate(item: Record<string, unknown>): string {
  for (const key of ["date", "loadDate", "dueDate", "startDate", "expiryDate", "createdAt", "updatedAt"]) {
    const v = item[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

export interface SyncStorageLike {
  getItem(key: string): string | null;
}

export interface SyncCompanyInput {
  id: string;
  name: string;
  baseCurrency: "YER" | "SAR" | "USD";
  createdAt: string;
  snapshot: LocalSnapshot | null;
}

/**
 * Pure, deterministic hydration of all 48 normalized SQLite tables.
 * Works identically in browser (IndexedDB + localStorage) and Node.js unit tests.
 */
export function populateSqliteDatabase(
  db: Database,
  input: {
    companies: SyncCompanyInput[];
    storage?: SyncStorageLike | null;
    migrationAudits?: Array<{ id: string; at: string; from: string; to: string; approvedBy: string; approvedRate: number; entriesCount: number }>;
    now?: string;
  },
): SqliteDbStatus {
  const now = input.now ?? new Date().toISOString();
  const storage = input.storage ?? null;

  db.run("PRAGMA foreign_keys = OFF;");
  db.run("BEGIN TRANSACTION;");
  try {
    for (const meta of SQLITE_TABLES_META) {
      db.run(`DELETE FROM "${meta.name}"`);
    }

    // 1. Seed all 11 sectors
    for (const s of BUSINESS_SECTOR_LIST) {
      const mapping = SECTOR_OPS_TABLE_MAP[s.id];
      db.run(
        `INSERT INTO sectors_catalog (id, order_no, name, short_name, description, ops_table, ops_route) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [s.id, s.order, s.name, s.shortName, s.description, mapping.table, mapping.route],
      );
    }

    // 2. Seed all 52 activities
    for (const p of ALL_BUSINESS_PROFILE_LIST) {
      const mapping = SECTOR_OPS_TABLE_MAP[p.sectorId];
      db.run(
        `INSERT INTO activities_catalog (
          id, sector_id, name, tagline, has_inventory, has_pos, has_barcode, has_expiry, has_serial, has_metering,
          ops_route, ops_table, core_engines_json, features_json, labels_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.sectorId,
          p.name,
          p.tagline,
          p.features.inventory ? 1 : 0,
          p.features.pos ? 1 : 0,
          p.features.barcode ? 1 : 0,
          p.features.expiryDates ? 1 : 0,
          p.features.serialNumbers ? 1 : 0,
          p.features.meteringDimensions || p.features.meterReadings ? 1 : 0,
          mapping.route,
          mapping.table,
          JSON.stringify(p.coreEngines),
          JSON.stringify(p.features),
          JSON.stringify(p.labels),
        ],
      );
    }

    // 3. Seed all ERP modules from NAV
    const groupBySlug = new Map<string, string>();
    for (const g of NAV) {
      for (const item of g.items) groupBySlug.set(item.slug, g.title);
    }
    for (const item of ALL_ITEMS) {
      db.run(
        `INSERT INTO modules_catalog (slug, title, group_name, phase, description, primary_tables) VALUES (?, ?, ?, ?, ?, ?)`,
        [item.slug, item.title, groupBySlug.get(item.slug) ?? "أخرى", item.phase, item.desc, MODULE_PRIMARY_TABLES[item.slug] ?? "ops_records"],
      );
    }

    // 4. Global app preferences
    if (storage) {
      for (const key of ["mizan-quick-actions-9", "mizan-msg-templates", "mizan-print-settings", "mizan-theme-settings"]) {
        const val = storage.getItem(key);
        if (val) {
          db.run(
            `INSERT INTO app_preferences (pref_key, value_json, updated_at) VALUES (?, ?, ?)`,
            [key, val, now],
          );
        }
      }
    }

    // 5. Hydrate every company and ALL its tables + ALL 11 sector tables
    const companiesList = input.companies.length > 0
      ? input.companies
      : [{ id: "primary", name: "الشركة الرئيسية", baseCurrency: "YER" as const, createdAt: now, snapshot: null }];

    for (const c of companiesList) {
      const snap = c.snapshot;
      const { companyId: baseWsId, activityId: scopeActId } = parseActivityDbScopeId(c.id);
      const storedProfile = storage
        ? safeJsonParse<{ profileId?: string; configured?: boolean; featureOverrides?: unknown; labelOverrides?: unknown }>(
            storage.getItem(`mizan-business-profile:${baseWsId}`),
          )
        : null;
      const effectiveActId = scopeActId;
      const profileMatchesScope = normalizeActivityId(storedProfile?.profileId) === effectiveActId;
      const readActJson = <T,>(prefix: string, fallback: T): T => {
        if (!storage) return fallback;
        const scoped = storage.getItem(activityStorageKey(prefix, c.id, effectiveActId));
        if (scoped) return safeJsonParse<T>(scoped) ?? fallback;
        const bare = storage.getItem(`${prefix}:${c.id}`);
        return safeJsonParse<T>(bare) ?? fallback;
      };
      const baseCur = snap?.company?.baseCurrency ?? c.baseCurrency ?? "YER";
      const displayCur = snap?.displayCur ?? baseCur;
      const rates = snap?.rates ?? { YER: 1, SAR: 530, USD: 2000 };

      db.run(
        `INSERT INTO companies (
          id, name, activity, base_currency, display_currency, profile_id, configured, phone, address, tax_number,
          fiscal_year_start, closed_through, rates_json, profile_overrides_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          snap?.company?.name ?? c.name,
          snap?.company?.activity ?? "",
          baseCur,
          displayCur,
          effectiveActId,
          storedProfile?.configured ? 1 : 0,
          snap?.company?.phone ?? "",
          snap?.company?.address ?? "",
          snap?.company?.taxNumber ?? "",
          snap?.company?.fiscalYearStart ?? "",
          snap?.company?.closedThrough ?? null,
          JSON.stringify(rates),
          profileMatchesScope && storedProfile
            ? JSON.stringify({ featureOverrides: storedProfile.featureOverrides, labelOverrides: storedProfile.labelOverrides })
            : null,
          c.createdAt,
          snap?.updatedAt ?? now,
        ],
      );

      for (const b of snap?.branches ?? []) {
        db.run(
          `INSERT INTO branches (company_id, id, code, name, city, phone, active) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [c.id, b.id, b.code, b.name, b.city, b.phone, b.active ? 1 : 0],
        );
      }

      for (const u of snap?.localUsers ?? []) {
        db.run(
          `INSERT INTO local_users (company_id, id, username, display_name, role, active, created_at, pin_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, u.id, u.username, u.displayName, u.role, u.active ? 1 : 0, u.createdAt, u.pinHash ?? null],
        );
      }

      for (const a of snap?.accounts ?? ACCOUNTS) {
        db.run(
          `INSERT OR REPLACE INTO accounts (company_id, code, name, type, parent_code, is_leaf, role, currency, nature, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, a.code, a.name, a.type, a.parent ?? null, a.leaf ? 1 : 0, a.role ?? null, a.cur ?? null, a.nature ?? null, a.active === false ? 0 : 1],
        );
      }

      for (const cc of snap?.costCenters ?? []) {
        db.run(
          `INSERT INTO cost_centers (company_id, id, code, name, parent_id, budget, active) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [c.id, cc.id, cc.code, cc.name, cc.parent ?? null, cc.budget ?? 0, cc.active ? 1 : 0],
        );
      }

      const currenciesMeta = storage ? safeJsonParse<Array<{ code?: string }>>(storage.getItem(`mizan-currencies-meta:${c.id}`)) : null;
      for (const cm of currenciesMeta ?? []) {
        const code = cm.code ?? "";
        if (!code) continue;
        db.run(
          `INSERT OR REPLACE INTO currencies_meta (company_id, code, payload_json, updated_at) VALUES (?, ?, ?, ?)`,
          [c.id, code, JSON.stringify(cm), now],
        );
      }

      const partyExtras = storage ? safeJsonParse<Record<string, unknown>>(storage.getItem(`mizan-party-extras:${c.id}`)) ?? {} : {};
      for (const p of snap?.parties ?? PARTIES) {
        db.run(
          `INSERT OR REPLACE INTO parties (company_id, id, name, kind, credit_limit, city, phone, currency, active, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, p.id, p.name, p.kind, p.limit ?? 0, p.city, p.phone, p.cur ?? null, p.active === false ? 0 : 1, partyExtras[p.id] ? JSON.stringify(partyExtras[p.id]) : null],
        );
      }

      const catFunds = readActJson<Record<string, string>>("mizan-category-funds", {});
      const cats = readActJson<string[]>("mizan-item-categories", []);
      for (const catName of cats) {
        if (!catName) continue;
        db.run(
          `INSERT OR REPLACE INTO item_categories (company_id, name, fund_account_code) VALUES (?, ?, ?)`,
          [c.id, catName, catFunds[catName] ?? null],
        );
      }

      const units = readActJson<string[]>("mizan-unit-catalog", []);
      for (const u of units) {
        if (!u) continue;
        db.run(`INSERT OR REPLACE INTO unit_catalog (company_id, unit_name) VALUES (?, ?)`, [c.id, u]);
      }

      for (const wh of snap?.warehouses ?? DEFAULT_WAREHOUSES) {
        db.run(
          `INSERT OR REPLACE INTO warehouses (company_id, id, name, location, active) VALUES (?, ?, ?, ?, ?)`,
          [c.id, wh.id, wh.name, wh.location, wh.active ? 1 : 0],
        );
      }

      const itemMeta = storage ? safeJsonParse<Record<string, { activityId?: string }>>(storage.getItem(`mizan-item-meta:${c.id}`)) ?? {} : {};
      const mainWhId = (snap?.warehouses ?? DEFAULT_WAREHOUSES)[0]?.id ?? "WH-MAIN";
      for (const it of snap?.items ?? ITEMS) {
        const activityId = resolveItemActivityId(it, itemMeta[it.code]);
        db.run(
          `INSERT OR REPLACE INTO items (
            company_id, code, barcode, name, unit, cost, price, stock, reorder_level, sold, prev_sold, active, alt_units_json, meta_json, activity_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.id, it.code, it.barcode, it.name, it.unit, it.cost, it.price, it.stock, it.reorder, it.sold, it.prevSold,
            it.active === false ? 0 : 1,
            it.altUnits ? JSON.stringify(it.altUnits) : null,
            itemMeta[it.code] ? JSON.stringify(itemMeta[it.code]) : null,
            activityId,
          ],
        );
        db.run(
          `INSERT OR REPLACE INTO warehouse_stocks (company_id, item_code, warehouse_id, qty) VALUES (?, ?, ?, ?)`,
          [c.id, it.code, mainWhId, it.stock],
        );
      }

      for (const e of snap?.entries ?? []) {
        const totalDr = Math.round(e.lines.reduce((s, l) => s + (l.dr || 0), 0) * 100) / 100;
        const totalCr = Math.round(e.lines.reduce((s, l) => s + (l.cr || 0), 0) * 100) / 100;
        db.run(
          `INSERT OR REPLACE INTO journal_entries (
            company_id, id, entry_no, entry_date, entry_type, status, currency, exchange_rate, base_rate,
            description, ref_no, is_auto, user_name, reverses_id, reversed_by_id, total_dr, total_cr, document_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.id, e.id, e.no, e.date, e.type, e.status, e.cur, e.rate, e.baseRate ?? null,
            e.desc, e.refNo ?? null, e.auto ? 1 : 0, e.user, e.reverses ?? null, e.reversedBy ?? null,
            totalDr, totalCr, e.document ? JSON.stringify(e.document) : null,
          ],
        );
        e.lines.forEach((l, idx) => {
          db.run(
            `INSERT INTO journal_lines (company_id, entry_id, line_no, account_code, dr, cr, party_id, cost_center_id, memo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [c.id, e.id, idx + 1, l.acc, l.dr || 0, l.cr || 0, l.party ?? null, l.costCenter ?? null, l.memo ?? null],
          );
        });
      }

      const jTemplates = storage ? safeJsonParse<Array<{ id?: string; name?: string }>>(storage.getItem(`mizan-journal-templates:${c.id}`)) ?? [] : [];
      jTemplates.forEach((t, idx) => {
        db.run(`INSERT OR REPLACE INTO journal_templates (company_id, id, name, payload_json) VALUES (?, ?, ?, ?)`, [c.id, t.id ?? `JT-${idx}`, t.name ?? "", JSON.stringify(t)]);
      });

      const jRec = storage ? safeJsonParse<Array<{ id?: string; name?: string }>>(storage.getItem(`mizan-journal-recurring:${c.id}`)) ?? [] : [];
      jRec.forEach((r, idx) => {
        db.run(`INSERT OR REPLACE INTO journal_recurring_rules (company_id, id, name, payload_json) VALUES (?, ?, ?, ?)`, [c.id, r.id ?? `JR-${idx}`, r.name ?? "", JSON.stringify(r)]);
      });

      const quotes = storage ? safeJsonParse<Array<{ id?: string; no?: string; status?: string; total?: number; cur?: string }>>(storage.getItem(`mizan-quotes:${c.id}`)) ?? [] : [];
      quotes.forEach((q, idx) => {
        db.run(`INSERT OR REPLACE INTO quotes (company_id, id, quote_no, status, total, currency, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)`, [c.id, q.id ?? `Q-${idx}`, q.no ?? "", q.status ?? "", q.total ?? 0, q.cur ?? baseCur, JSON.stringify(q)]);
      });

      const stocktakes = storage ? safeJsonParse<Array<{ id?: string; date?: string; status?: string }>>(storage.getItem(`mizan-stocktakes:${c.id}`)) ?? [] : [];
      stocktakes.forEach((st, idx) => {
        db.run(`INSERT OR REPLACE INTO stocktakes (company_id, id, take_date, status, payload_json) VALUES (?, ?, ?, ?, ?)`, [c.id, st.id ?? `ST-${idx}`, st.date ?? "", st.status ?? "", JSON.stringify(st)]);
      });

      for (const bom of snap?.boms ?? []) {
        db.run(
          `INSERT OR REPLACE INTO manufacturing_boms (company_id, id, code, name, finished_item_code, output_qty, overhead_cost, components_json, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, bom.id, bom.code, bom.name, bom.finishedItemCode, bom.outputQty, bom.overheadCost, JSON.stringify(bom.components), bom.active ? 1 : 0],
        );
      }

      for (const po of snap?.productionOrders ?? []) {
        db.run(
          `INSERT OR REPLACE INTO production_orders (company_id, id, order_no, order_date, bom_id, finished_item_code, warehouse_id, output_qty, total_cost, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, po.id, po.no, po.date, po.bomId, po.finishedItemCode, po.warehouseId, po.outputQty, po.totalCost, JSON.stringify(po)],
        );
      }

      for (const sh of snap?.posShifts ?? []) {
        db.run(
          `INSERT OR REPLACE INTO pos_shifts (company_id, id, opened_at, opened_by, warehouse_id, cash_account, opening_cash, cash_sales, credit_sales, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, sh.id, sh.openedAt, sh.openedBy, sh.warehouseId, sh.cashAccount, sh.openingCash, sh.cashSales, sh.creditSales, JSON.stringify(sh)],
        );
      }

      const parked = readActJson<Array<{ id?: string; label?: string }>>("mizan-pos-parked", []);
      parked.forEach((pk, idx) => {
        db.run(`INSERT OR REPLACE INTO pos_parked_carts (company_id, id, label, payload_json) VALUES (?, ?, ?, ?)`, [c.id, pk.id ?? `PK-${idx}`, pk.label ?? "", JSON.stringify(pk)]);
      });

      const lastRcpt = readActJson<{ no?: string; total?: number } | null>("mizan-pos-last-receipt", null);
      if (lastRcpt) {
        db.run(`INSERT OR REPLACE INTO pos_receipts (company_id, id, receipt_no, total, payload_json) VALUES (?, ?, ?, ?, ?)`, [c.id, "LAST", lastRcpt.no ?? "", lastRcpt.total ?? 0, JSON.stringify(lastRcpt)]);
      }

      const mAccts = storage ? safeJsonParse<Array<{ id?: string; customerName?: string }>>(storage.getItem(`mizan-metering-accounts:${c.id}`)) ?? [] : [];
      mAccts.forEach((m, idx) => {
        db.run(`INSERT OR REPLACE INTO metering_accounts (company_id, id, customer_name, payload_json) VALUES (?, ?, ?, ?)`, [c.id, m.id ?? `MA-${idx}`, m.customerName ?? "", JSON.stringify(m)]);
      });

      const mInvs = storage ? safeJsonParse<Array<{ id?: string; date?: string; amount?: number }>>(storage.getItem(`mizan-metering-invoices:${c.id}`)) ?? [] : [];
      mInvs.forEach((mi, idx) => {
        db.run(`INSERT OR REPLACE INTO metering_invoices (company_id, id, invoice_date, amount, payload_json) VALUES (?, ?, ?, ?, ?)`, [c.id, mi.id ?? `MI-${idx}`, mi.date ?? "", mi.amount ?? 0, JSON.stringify(mi)]);
      });

      for (const emp of snap?.employees ?? []) {
        db.run(
          `INSERT OR REPLACE INTO employees (company_id, id, code, name, role, department, hire_date, base_salary, allowances, deductions, phone, cost_center, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, emp.id, emp.code, emp.name, emp.role, emp.department, emp.hireDate, emp.baseSalary, emp.allowances, emp.deductions, emp.phone, emp.costCenter ?? null, emp.active ? 1 : 0],
        );
      }

      for (const pr of snap?.payrollRuns ?? []) {
        db.run(
          `INSERT OR REPLACE INTO payroll_runs (company_id, id, period, run_date, status, total_gross, total_deductions, total_net, paid_amount, lines_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, pr.id, pr.period, pr.date, pr.status, pr.totalGross, pr.totalDeductions, pr.totalNet, pr.paidAmount ?? 0, JSON.stringify(pr.lines)],
        );
      }

      for (const fa of snap?.fixedAssets ?? []) {
        db.run(
          `INSERT OR REPLACE INTO fixed_assets (company_id, id, code, name, category, asset_account, purchase_date, cost, salvage_value, useful_life_months, method, accumulated_opening, history_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [c.id, fa.id, fa.code, fa.name, fa.category, fa.assetAccount, fa.purchaseDate, fa.cost, fa.salvageValue, fa.usefulLifeMonths, fa.method, fa.accumulatedOpening, fa.depreciationHistory ? JSON.stringify(fa.depreciationHistory) : null],
        );
      }

      const trash = storage ? safeJsonParse<Array<{ id?: string; kind?: string; deletedAt?: string }>>(storage.getItem(`mizan-trash:${c.id}`)) ?? [] : [];
      trash.forEach((tr, idx) => {
        db.run(`INSERT OR REPLACE INTO trash_items (company_id, id, kind, deleted_at, payload_json) VALUES (?, ?, ?, ?, ?)`, [c.id, tr.id ?? `TR-${idx}`, tr.kind ?? "", tr.deletedAt ?? "", JSON.stringify(tr)]);
      });

      // ALL 11 specialized sector ops tables + flattened ops_records
      for (const sectorId of Object.keys(SECTOR_OPS_TABLE_MAP) as BusinessSectorId[]) {
        const map = SECTOR_OPS_TABLE_MAP[sectorId];
        const raw = storage ? storage.getItem(`${map.storagePrefix}${c.id}`) : null;
        const parsed = safeJsonParse<Record<string, unknown>>(raw) ?? {};
        let recordCount = 0;

        for (const [collectionName, value] of Object.entries(parsed)) {
          if (!Array.isArray(value)) continue;
          value.forEach((row, idx) => {
            if (!row || typeof row !== "object") return;
            const obj = row as Record<string, unknown>;
            const recordKey = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `${collectionName}-${idx + 1}`;
            const title = extractRecordTitle(obj, recordKey);
            const status = typeof obj.status === "string" ? obj.status : typeof obj.stage === "string" ? obj.stage : "";
            const amount = extractRecordAmount(obj);
            const currency = typeof obj.currency === "string" ? obj.currency : baseCur;
            const recordDate = extractRecordDate(obj);
            db.run(
              `INSERT OR REPLACE INTO ops_records (company_id, sector_id, collection_name, record_key, title, status, amount, currency, record_date, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [c.id, sectorId, collectionName, recordKey, title, status, amount, currency, recordDate, JSON.stringify(obj), now],
            );
            recordCount += 1;
          });
        }

        // Include companion Pro suite records (mizan-medical-pro, mizan-stations-pro, mizan-construction-pro) when present.
        const proRaw = readProStoreRaw(storage, sectorId, c.id, baseWsId, effectiveActId);
        const proParsed = proRaw ? safeJsonParse<Record<string, unknown>>(proRaw) : null;
        if (proParsed && typeof proParsed === "object") {
          for (const [collectionName, value] of Object.entries(proParsed)) {
            if (!Array.isArray(value)) continue;
            value.forEach((row, idx) => {
              if (!row || typeof row !== "object") return;
              const obj = row as Record<string, unknown>;
              const recordKey = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `pro-${collectionName}-${idx + 1}`;
              const title = extractRecordTitle(obj, recordKey);
              const status = typeof obj.status === "string" ? obj.status : typeof obj.stage === "string" ? obj.stage : "";
              const amount = extractRecordAmount(obj);
              const currency = typeof obj.currency === "string" ? obj.currency : baseCur;
              const recordDate = extractRecordDate(obj);
              db.run(
                `INSERT OR REPLACE INTO ops_records (company_id, sector_id, collection_name, record_key, title, status, amount, currency, record_date, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [c.id, sectorId, `pro:${collectionName}`, recordKey, title, status, amount, currency, recordDate, JSON.stringify(obj), now],
              );
              recordCount += 1;
            });
          }
        }

        const storedState = proParsed ? { ...parsed, proSuite: proParsed } : parsed;
        db.run(
          `INSERT OR REPLACE INTO "${map.table}" (company_id, state_json, record_count, updated_at) VALUES (?, ?, ?, ?)`,
          [c.id, JSON.stringify(storedState), recordCount, now],
        );
      }

      // Integrated Clinics & Medical Centers: medical_visits & prescriptions_and_orders
      const emrRaw = storage ? storage.getItem(`mizan-clinic-emr:${c.id}`) : null;
      const emrState = safeJsonParse<{
        visits?: Array<{
          id: string;
          patientId?: string;
          doctorId?: string;
          departmentType?: string;
          visitDate?: string;
          vitals?: Record<string, unknown>;
          diagnosis?: string;
          clinicalData?: Record<string, unknown>;
          invoiceId?: string;
          status?: string;
        }>;
        orders?: Array<{
          id: string;
          visitId: string;
          orderType: string;
          details?: Record<string, unknown>;
          status?: string;
          createdAt?: string;
        }>;
      }>(emrRaw);

      for (const v of emrState?.visits ?? []) {
        if (!v?.id) continue;
        db.run(
          `INSERT OR REPLACE INTO medical_visits (id, company_id, patient_id, doctor_id, department_type, visit_date, vitals_json, diagnosis, clinical_data_json, invoice_id, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            v.id,
            c.id,
            v.patientId ?? "",
            v.doctorId ?? "",
            v.departmentType ?? "internal_er",
            v.visitDate ?? "",
            JSON.stringify(v.vitals ?? {}),
            v.diagnosis ?? "",
            JSON.stringify(v.clinicalData ?? {}),
            v.invoiceId ?? null,
            v.status ?? "open",
            now,
          ],
        );
      }

      for (const o of emrState?.orders ?? []) {
        if (!o?.id || !o?.visitId) continue;
        const safeType = ["rx", "lab", "radiology", "dental_lab"].includes(o.orderType) ? o.orderType : "rx";
        db.run(
          `INSERT OR REPLACE INTO prescriptions_and_orders (id, company_id, visit_id, order_type, details_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            o.id,
            c.id,
            o.visitId,
            safeType,
            JSON.stringify(o.details ?? {}),
            o.status ?? "pending",
            o.createdAt ?? now,
          ],
        );
      }
    }

    // Migration audits
    const primaryCompanyId = companiesList[0].id;
    for (const au of input.migrationAudits ?? []) {
      db.run(
        `INSERT OR REPLACE INTO audit_logs (id, company_id, at, action, entity_type, entity_id, details_json) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [au.id, primaryCompanyId, au.at, "currency_migration", "company", primaryCompanyId, JSON.stringify(au)],
      );
    }

    db.run("COMMIT;");
  } catch (err) {
    db.run("ROLLBACK;");
    throw err;
  } finally {
    db.run("PRAGMA foreign_keys = ON;");
  }

  return getDbStatus(db, now);
}

// ============================================================================
// IndexedDB Binary Persistence for the SQLite File
// ============================================================================

function openSqliteIdb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB غير متاح لحفظ ملف SQLite محلياً."));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SQLITE_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SQLITE_IDB_STORE)) {
        db.createObjectStore(SQLITE_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("تعذر فتح مخزن SQLite المحلي."));
  });
}

export async function saveSqliteBinaryToIdb(bytes: Uint8Array): Promise<void> {
  const idb = await openSqliteIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(SQLITE_IDB_STORE, "readwrite");
      tx.objectStore(SQLITE_IDB_STORE).put(bytes, SQLITE_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ ملف SQLite."));
    });
  } finally {
    idb.close();
  }
}

export async function loadSqliteBinaryFromIdb(): Promise<Uint8Array | null> {
  const idb = await openSqliteIdb();
  try {
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = idb.transaction(SQLITE_IDB_STORE, "readonly");
      const req = tx.objectStore(SQLITE_IDB_STORE).get(SQLITE_IDB_KEY);
      req.onsuccess = () => {
        const res = req.result;
        if (res instanceof Uint8Array) resolve(res);
        else if (res instanceof ArrayBuffer) resolve(new Uint8Array(res));
        else resolve(null);
      };
      req.onerror = () => reject(req.error ?? new Error("تعذرت قراءة ملف SQLite."));
    });
  } finally {
    idb.close();
  }
}

export async function saveSqliteBinaryForKey(key: string, bytes: Uint8Array): Promise<void> {
  const idb = await openSqliteIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(SQLITE_IDB_STORE, "readwrite");
      tx.objectStore(SQLITE_IDB_STORE).put(bytes, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ ملف SQLite."));
    });
  } finally {
    idb.close();
  }
}

export async function syncActivityToSqlite(input: {
  scopeId: string;
  companyName: string;
  baseCurrency: "YER" | "SAR" | "USD";
  createdAt?: string;
}): Promise<{ db: Database; status: SqliteDbStatus; bytes: Uint8Array }> {
  const db = await createEmptySqliteDb();
  const snapshot = await readLocalSnapshot(input.scopeId);
  const status = populateSqliteDatabase(db, {
    companies: [
      {
        id: input.scopeId,
        name: input.companyName,
        baseCurrency: input.baseCurrency,
        createdAt: input.createdAt ?? new Date().toISOString(),
        snapshot,
      },
    ],
    storage: typeof window !== "undefined" ? window.localStorage : null,
  });
  const exported = prepareSqliteForExport(db);
  await saveSqliteBinaryForKey(`mizan-sqlite:${input.scopeId}`, exported.bytes);
  return {
    db,
    bytes: exported.bytes,
    status: { ...status, schemaVersion: exported.schemaVersion, byteSize: exported.byteSize },
  };
}

export async function syncLiveAppToSqlite(): Promise<{ db: Database; status: SqliteDbStatus }> {
  const db = await createEmptySqliteDb();
  const registry = await readCompaniesRegistry();
  const companies: SyncCompanyInput[] = [];
  const seen = new Set<string>();
  for (const c of registry.companies) {
    const actIds = loadActivityScopesRegistry(c.id);
    for (const actId of actIds) {
      const scopeId = activityDbScopeId(c.id, actId);
      if (seen.has(scopeId)) continue;
      seen.add(scopeId);
      const snapshot = await readLocalSnapshot(scopeId);
      // Include default company scope always, and include non-default activity scopes when initialized.
      if (scopeId === c.id || snapshot) {
        companies.push({
          id: scopeId,
          name: c.name,
          baseCurrency: c.baseCurrency,
          createdAt: c.createdAt,
          snapshot,
        });
      }
    }
  }
  const migrationAudits = await readCurrencyMigrationAudit().catch(() => []);
  const status = populateSqliteDatabase(db, {
    companies,
    storage: typeof window !== "undefined" ? window.localStorage : null,
    migrationAudits,
  });
  const exported = prepareSqliteForExport(db);
  await saveSqliteBinaryToIdb(exported.bytes);
  return { db, status: { ...status, schemaVersion: exported.schemaVersion, byteSize: exported.byteSize } };
}

export function exportCheckpointSqlite(db: Database): PreparedSqliteExport {
  return prepareSqliteForExport(db);
}

export async function loadOrSyncSqlite(): Promise<{ db: Database; status: SqliteDbStatus; migrationReport?: SqliteMigrationReport }> {
  try {
    const saved = await loadSqliteBinaryFromIdb();
    if (saved && saved.byteLength > 0 && !validateSqliteFileBytes(saved)) {
      const SQL = await getSqlJs();
      const db = new SQL.Database(saved);
      const migrationReport = runSqliteMigrations(db);
      if (migrationReport.migrated) {
        const exported = prepareSqliteForExport(db);
        await saveSqliteBinaryToIdb(exported.bytes);
      }
      const status = getDbStatus(db);
      if (status.tableCount === SQLITE_TABLES_META.length && status.integrity === "ok") {
        return { db, status, migrationReport };
      }
      db.close();
    }
  } catch {
    // Fallback to clean sync from live app stores.
  }
  return syncLiveAppToSqlite();
}

/**
 * Validates, migrates, checkpoints, and stores an imported SQLite binary inside
 * the secondary IndexedDB SQLite mirror (`mizan-sqlite-store`) for inspection
 * and SQL queries. Does NOT overwrite live operational app data in
 * `local-store` / `localStorage` (because fields such as `retailCycle` and
 * `entry.opKey` are maintained in the primary operational store).
 */
export async function importSqliteBinaryFile(bytes: Uint8Array): Promise<{
  db: Database;
  status: SqliteDbStatus;
  migrationReport: SqliteMigrationReport;
  restoredToLiveApp: false;
}> {
  const headerError = validateSqliteFileBytes(bytes);
  if (headerError) {
    throw new Error(headerError);
  }
  const SQL = await getSqlJs();
  let db: Database;
  try {
    db = new SQL.Database(bytes);
  } catch {
    throw new Error("تعذر فتح ملف SQLite — قد يكون الملف تالفاً أو غير مكتمل.");
  }
  try {
    const integrityRes = db.exec("PRAGMA integrity_check");
    const integrity = String(integrityRes[0]?.values?.[0]?.[0] ?? "unknown");
    if (integrity !== "ok") {
      throw new Error(`فشل فحص تكامل ملف SQLite: ${integrity}`);
    }
    const tableRes = db.exec(`SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`);
    const initialCount = Number(tableRes[0]?.values?.[0]?.[0] ?? 0);
    if (initialCount === 0) {
      throw new Error("ملف SQLite المستورد لا يحتوي على أي جداول.");
    }

    // Automatically upgrade older schema versions (e.g. phone v0/v1 -> Windows v2)
    const migrationReport = runSqliteMigrations(db);
    runWalCheckpointTruncate(db);
    const status = getDbStatus(db);
    await saveSqliteBinaryToIdb(db.export());
    return { db, status, migrationReport, restoredToLiveApp: false };
  } catch (err) {
    db.close();
    throw err;
  }
}

export function queryResultToCsv(res: SqlQueryResult): string {
  const esc = (v: SqlValue) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [res.columns.map(esc).join(","), ...res.rows.map((r) => r.map(esc).join(","))].join("\n");
}

export const READY_SQL_QUERIES: { id: string; label: string; sql: string }[] = [
  {
    id: "coverage",
    label: "تغطية الـ 11 قطاعاً والـ 52 نشاطاً",
    sql: "SELECT order_no, sector_name, activity_id, activity_name, ops_table, sector_record_count FROM v_activity_coverage;",
  },
  {
    id: "tables",
    label: "جرد الـ 48 جدولاً من sqlite_master",
    sql: "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name;",
  },
  {
    id: "trial_balance",
    label: "ميزان المراجعة (SQL View)",
    sql: "SELECT code, name, type, total_dr, total_cr, net_balance FROM v_trial_balance;",
  },
  {
    id: "ops_summary",
    label: "ملخص سجلات القطاعات التشغيلية",
    sql: "SELECT sector_id, collection_name, rows_count, total_amount FROM v_ops_summary;",
  },
  {
    id: "parties",
    label: "دليل العملاء والموردين",
    sql: "SELECT id, name, kind, city, phone, credit_limit FROM parties ORDER BY kind, id;",
  },
  {
    id: "integrity",
    label: "فحص سلامة القاعدة (Integrity Check)",
    sql: "PRAGMA integrity_check;",
  },
];
