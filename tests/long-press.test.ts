import test from "node:test";
import assert from "node:assert/strict";
import {
  LONG_PRESS_CLICK_SUPPRESS_MS,
  LONG_PRESS_MOVE_THRESHOLD_PX,
  shouldCancelLongPress,
  shouldConsumeClickAfterLongPress,
} from "../src/lib/long-press";

test("shouldCancelLongPress tolerates small jitter within threshold", () => {
  assert.equal(shouldCancelLongPress(100, 100, 105, 104), false);
  assert.equal(shouldCancelLongPress(100, 100, 100 + LONG_PRESS_MOVE_THRESHOLD_PX, 100), false);
});

test("shouldCancelLongPress cancels when pointer moves beyond threshold", () => {
  assert.equal(shouldCancelLongPress(100, 100, 112, 100), true);
  assert.equal(shouldCancelLongPress(100, 100, 108, 108), true);
  assert.equal(shouldCancelLongPress(50, 50, 50, 55, 4), true);
});

test("shouldConsumeClickAfterLongPress suppresses trailing click inside window only", () => {
  assert.equal(shouldConsumeClickAfterLongPress(null, 2000), false);
  assert.equal(shouldConsumeClickAfterLongPress(1000, 1150), true);
  assert.equal(shouldConsumeClickAfterLongPress(1000, 1000 + LONG_PRESS_CLICK_SUPPRESS_MS), true);
  assert.equal(shouldConsumeClickAfterLongPress(1000, 1000 + LONG_PRESS_CLICK_SUPPRESS_MS + 1), false);
  assert.equal(shouldConsumeClickAfterLongPress(2000, 1900), false);
});
