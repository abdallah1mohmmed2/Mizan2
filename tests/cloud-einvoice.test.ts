import test from "node:test";
import assert from "node:assert/strict";
import {
  detectSyncConflict,
  reassembleChunks,
  serializeSnapshotCanonical,
  sha256Hex,
  splitSnapshotIntoChunks,
  summarizeSnapshot,
} from "../src/lib/cloud-sync-utils";
import type { LocalSnapshot } from "../src/lib/local-store";

function sampleSnapshot(entryCount: number): Omit<LocalSnapshot, "updatedAt"> {
  return {
    schemaVersion: 9,
    company: {
      name: "شركة الميزان التجريبية",
      activity: "تجارة",
      branch: "المركز الرئيسي",
      phone: "",
      address: "الرياض",
      baseCurrency: "SAR",
      fiscalYearStart: "2026-01-01",
      user: "مدير",
      role: "مدير النظام",
      taxNumber: "310122393500003",
    },
    entries: Array.from({ length: entryCount }, (_, i) => ({
      id: `E-${i}`,
      no: `SAL-${i + 1}`,
      date: "2026-06-01",
      type: "sales",
      desc: "بيع",
      cur: "SAR",
      rate: 1,
      status: "posted",
      auto: true,
      user: "مدير",
      lines: [
        { acc: "1101", dr: 115, cr: 0 },
        { acc: "4101", dr: 0, cr: 100 },
        { acc: "2103", dr: 0, cr: 15 },
      ],
    })),
    rates: { YER: 0.007, SAR: 1, USD: 3.75 },
    displayCur: "SAR",
  };
}

test("cloud sync chunking and SHA-256 reassembly preserve snapshot integrity", async () => {
  const snap = sampleSnapshot(3);
  const serialized = serializeSnapshotCanonical(snap);
  const originalHash = await sha256Hex(serialized);
  const chunks = splitSnapshotIntoChunks(serialized, 200);
  assert.ok(chunks.length >= 2);
  const rebuilt = reassembleChunks(
    chunks.map((data, index) => ({ index, data })).reverse(),
  );
  const rebuiltHash = await sha256Hex(rebuilt);
  assert.equal(rebuiltHash, originalHash);
  assert.throws(() => reassembleChunks([{ index: 0, data: "a" }, { index: 2, data: "c" }]));
});

test("detectSyncConflict distinguishes in_sync, local_ahead, cloud_ahead, and conflict", async () => {
  const snapA = sampleSnapshot(1);
  const snapB = sampleSnapshot(2);
  const hashA = await sha256Hex(serializeSnapshotCanonical(snapA));
  const hashB = await sha256Hex(serializeSnapshotCanonical(snapB));
  const sumA = summarizeSnapshot(snapA, { email: "a@example.com", name: "A" });
  const sumB = summarizeSnapshot(snapB, { email: "b@example.com", name: "B" });

  assert.equal(
    detectSyncConflict({
      localHash: hashA,
      lastSyncedHash: hashA,
      lastSyncedVersion: 1,
      cloudHash: hashA,
      cloudVersion: 1,
      localSnapshot: snapA,
      cloudSummary: sumA,
    }).status,
    "in_sync",
  );

  assert.equal(
    detectSyncConflict({
      localHash: hashB,
      lastSyncedHash: hashA,
      lastSyncedVersion: 1,
      cloudHash: hashA,
      cloudVersion: 1,
      localSnapshot: snapB,
      cloudSummary: sumA,
    }).status,
    "local_ahead",
  );

  assert.equal(
    detectSyncConflict({
      localHash: hashA,
      lastSyncedHash: hashA,
      lastSyncedVersion: 1,
      cloudHash: hashB,
      cloudVersion: 2,
      localSnapshot: snapA,
      cloudSummary: sumB,
    }).status,
    "cloud_ahead",
  );

  const hashC = await sha256Hex(serializeSnapshotCanonical(sampleSnapshot(3)));
  assert.equal(
    detectSyncConflict({
      localHash: hashB,
      lastSyncedHash: hashA,
      lastSyncedVersion: 1,
      cloudHash: hashC,
      cloudVersion: 2,
      localSnapshot: snapB,
      cloudSummary: sumB,
    }).status,
    "conflict",
  );
});
