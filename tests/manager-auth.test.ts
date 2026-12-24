import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { hashLocalPin, verifyLocalPin } from "../src/lib/manager-auth";

test("local PIN uses salted PBKDF2 and verifies only the matching PIN", async () => {
  const stored = await hashLocalPin("482615");
  assert.match(stored, /^PBKDF2-SHA256\$310000\$/);
  assert.equal(await verifyLocalPin("482615", stored), true);
  assert.equal(await verifyLocalPin("482616", stored), false);
  assert.equal(await verifyLocalPin("482615", ""), false);
});

test("legacy local PIN hashes remain verifiable for automatic migration", async () => {
  const legacy = createHash("sha256").update("mizan-pin:1234").digest("base64");
  assert.equal(await verifyLocalPin("1234", legacy), true);
  assert.equal(await verifyLocalPin("1235", legacy), false);
});
