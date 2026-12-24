import test from "node:test";
import assert from "node:assert/strict";
import { CURRENCY_PRESETS, isSupportedBaseCur, safeCalcEval } from "../src/lib/quick-forms-store";

test("safeCalcEval evaluates arithmetic, parentheses, Arabic digits, and rejects unsafe input", () => {
  assert.equal(safeCalcEval("1500*3+200"), 4700);
  assert.equal(safeCalcEval("(100+50)*2÷3"), 100);
  assert.equal(safeCalcEval("١٥٠٠×٢+٥٠٠"), 3500);
  assert.equal(safeCalcEval("10,000 - 2,500.5"), 7499.5);
  assert.equal(safeCalcEval("10/0"), null);
  assert.equal(safeCalcEval("alert(1)"), null);
  assert.equal(safeCalcEval(""), null);
});

test("CURRENCY_PRESETS includes core currencies and isSupportedBaseCur validates system codes", () => {
  const codes = new Set(CURRENCY_PRESETS.map((c) => c.code));
  assert.ok(codes.has("YER"));
  assert.ok(codes.has("SAR"));
  assert.ok(codes.has("USD"));
  assert.ok(codes.has("AED"));
  assert.equal(isSupportedBaseCur("YER"), true);
  assert.equal(isSupportedBaseCur("EUR"), false);
});
