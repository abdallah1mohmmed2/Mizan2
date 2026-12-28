import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getSqlJs } from "../src/lib/sqlite-db";
import {
  MIGRATION_HISTORY_PREF_KEY,
  SQLITE_EXPORT_FILENAME,
  getSqliteSchemaVersion,
  hasSqliteMagicHeader,
  prepareSqliteForExport,
  runSqliteMigrations,
  setSqliteSchemaVersion,
  validateSqliteFileBytes,
} from "../src/lib/sqlite-migrations";
import { SQLITE_DDL, SQLITE_SCHEMA_VERSION, SQLITE_TABLES_META } from "../src/lib/sqlite-schema";

describe("SQLite direct backup, WAL checkpoint, and automatic migrations", () => {
  it("validates SQLite magic header and rejects empty/corrupt buffers", () => {
    assert.equal(SQLITE_EXPORT_FILENAME, "mizan.db");
    assert.ok(validateSqliteFileBytes(new Uint8Array(0)));
    assert.ok(validateSqliteFileBytes(new TextEncoder().encode("not a sqlite database file")));
    assert.equal(hasSqliteMagicHeader(new Uint8Array([1, 2, 3])), false);
  });

  it("auto-migrates a legacy v0 database to current schema version while preserving data and 48-table contract", async () => {
    const SQL = await getSqlJs();
    const db = new SQL.Database();
    try {
      // Simulate a legacy phone backup created before user_version existed
      db.run(SQLITE_DDL);
      setSqliteSchemaVersion(db, 0);
      db.run("DROP INDEX IF EXISTS idx_entries_company_status;");
      db.run("DROP INDEX IF EXISTS idx_ops_records_date;");
      db.run(
        `INSERT INTO companies (id, name, base_currency, display_currency, rates_json, created_at, updated_at)
         VALUES ('co-phone', 'متجر الهاتف', 'YER', 'YER', '{}', '2026-01-01', '2026-01-01');`,
      );

      const report = runSqliteMigrations(db, SQLITE_SCHEMA_VERSION, "2026-12-27T12:00:00Z");
      assert.equal(report.fromVersion, 0);
      assert.equal(report.toVersion, SQLITE_SCHEMA_VERSION);
      assert.equal(report.migrated, true);
      assert.equal(report.appliedSteps.length, 3);
      assert.equal(getSqliteSchemaVersion(db), SQLITE_SCHEMA_VERSION);

      // Existing data intact
      const coRes = db.exec(`SELECT name FROM companies WHERE id = 'co-phone';`);
      assert.equal(coRes[0]?.values?.[0]?.[0], "متجر الهاتف");

      // Migration history logged in app_preferences without adding extra tables beyond 48
      const histRes = db.exec(
        `SELECT value_json FROM app_preferences WHERE pref_key = '${MIGRATION_HISTORY_PREF_KEY}';`,
      );
      const history = JSON.parse(String(histRes[0]?.values?.[0]?.[0] ?? "[]"));
      assert.equal(history.length, 3);

      // Exact 48-table contract preserved
      const tblRes = db.exec(
        `SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';`,
      );
      assert.equal(tblRes[0]?.values?.[0]?.[0], SQLITE_TABLES_META.length);

      // Idempotent second run applies 0 steps
      const second = runSqliteMigrations(db, SQLITE_SCHEMA_VERSION);
      assert.equal(second.migrated, false);
      assert.equal(second.appliedSteps.length, 0);

      // New v2 indexes exist
      const idxRes = db.exec(
        `SELECT name FROM sqlite_master WHERE type='index' AND name IN ('idx_entries_company_status', 'idx_ops_records_date');`,
      );
      assert.equal(idxRes[0]?.values?.length ?? 0, 2);
    } finally {
      db.close();
    }
  });

  it("executes WAL checkpoint and exports a valid SQLite 3 binary with stamped schema version", async () => {
    const SQL = await getSqlJs();
    const db = new SQL.Database();
    try {
      db.run(SQLITE_DDL);
      const prepared = prepareSqliteForExport(db);
      assert.equal(prepared.integrity, "ok");
      assert.equal(prepared.schemaVersion, SQLITE_SCHEMA_VERSION);
      assert.equal(prepared.walCheckpoint.executed, true);
      assert.equal(hasSqliteMagicHeader(prepared.bytes), true);
      assert.equal(validateSqliteFileBytes(prepared.bytes), null);
      assert.ok(prepared.byteSize > 0);
    } finally {
      db.close();
    }
  });

  it("rejects importing a database with a newer schema version than the app supports", async () => {
    const SQL = await getSqlJs();
    const db = new SQL.Database();
    try {
      db.run(SQLITE_DDL);
      setSqliteSchemaVersion(db, 999);
      assert.throws(() => runSqliteMigrations(db, SQLITE_SCHEMA_VERSION), /أحدث من إصدار التطبيق الحالي/);
    } finally {
      db.close();
    }
  });
});
