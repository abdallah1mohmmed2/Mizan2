import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanShortTranscript,
  computeFloatingMicPlacement,
  detectVoiceFieldMode,
  extractSpokenPhone,
  formatVoiceTranscriptForMode,
  isVoiceTargetEligible,
} from "../src/lib/voice-input";

test("isVoiceTargetEligible accepts text/search/number/textarea/contenteditable and excludes passwords, dates, checks, disabled", () => {
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "search" }), true);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "number" }), true);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "tel" }), true);
  assert.equal(isVoiceTargetEligible({ tagName: "TEXTAREA" }), true);
  assert.equal(isVoiceTargetEligible({ tagName: "DIV", isContentEditable: true }), true);

  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "password" }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "date" }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "file" }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "text", disabled: true }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "text", readOnly: true }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "INPUT", type: "text", dataNoVoice: "true" }), false);
  assert.equal(isVoiceTargetEligible({ tagName: "SELECT" }), false);
});

test("detectVoiceFieldMode distinguishes numeric, phone, search, append, and text fields", () => {
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "number" }), "numeric");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "text", inputMode: "decimal" }), "numeric");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "tel" }), "phone");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "text", placeholder: "رقم الجوال" }), "phone");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "search" }), "search");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "text", placeholder: "ابحث عن عميل…" }), "search");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "text", placeholder: "ابحث بالاسم، رقم الهاتف، الكود، أو المجموعة الفرعية..." }), "search");
  assert.equal(detectVoiceFieldMode({ tagName: "TEXTAREA" }), "append");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "text", placeholder: "ملاحظات الفاتورة" }), "append");
  assert.equal(detectVoiceFieldMode({ tagName: "INPUT", type: "text", placeholder: "اسم العميل" }), "text");
});

test("formatVoiceTranscriptForMode handles Arabic spoken numbers, phones, search punctuation, append, and selection replace", () => {
  assert.equal(cleanShortTranscript("شركة الأمل."), "شركة الأمل");
  assert.equal(extractSpokenPhone("٧٧٧ 123 456"), "777123456");
  assert.equal(extractSpokenPhone("+967 777 000 111"), "+967777000111");

  const numWords = formatVoiceTranscriptForMode({
    transcript: "خمسة آلاف",
    currentValue: "",
    mode: "numeric",
  });
  assert.equal(numWords.ok, true);
  assert.equal(numWords.value, "5000");

  const numArabicDigits = formatVoiceTranscriptForMode({
    transcript: "١٢٥٠.٥",
    currentValue: "0",
    mode: "numeric",
  });
  assert.equal(numArabicDigits.value, "1250.5");

  const phone = formatVoiceTranscriptForMode({
    transcript: "سبعة 777 123 456",
    currentValue: "",
    mode: "phone",
  });
  assert.equal(phone.ok, true);
  assert.equal(phone.value, "777123456");

  const search = formatVoiceTranscriptForMode({
    transcript: "أحمد علي.",
    currentValue: "قديم",
    mode: "search",
  });
  assert.equal(search.value, "أحمد علي");

  const append = formatVoiceTranscriptForMode({
    transcript: "تسليم فوري",
    currentValue: "فاتورة آجلة",
    mode: "append",
  });
  assert.equal(append.value, "فاتورة آجلة تسليم فوري");

  const replaceSel = formatVoiceTranscriptForMode({
    transcript: "صنعاء",
    currentValue: "الفرع: عدن",
    mode: "append",
    selectionStart: 7,
    selectionEnd: 10,
  });
  assert.equal(replaceSel.value, "الفرع: صنعاء");
});

test("computeFloatingMicPlacement handles RTL, LTR, textarea, narrow inputs, and offscreen hiding", () => {
  const rtlInput = computeFloatingMicPlacement({
    rect: { top: 100, left: 200, right: 500, bottom: 140, width: 300, height: 40 },
    isRtl: true,
    isTextarea: false,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(rtlInput.visible, true);
  assert.equal(rtlInput.left, 206);
  assert.equal(rtlInput.top, 106);

  const ltrInput = computeFloatingMicPlacement({
    rect: { top: 100, left: 200, right: 500, bottom: 140, width: 300, height: 40 },
    isRtl: false,
    isTextarea: false,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(ltrInput.visible, true);
  assert.equal(ltrInput.left, 466);

  const textarea = computeFloatingMicPlacement({
    rect: { top: 100, left: 200, right: 500, bottom: 260, width: 300, height: 160 },
    isRtl: true,
    isTextarea: true,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(textarea.top, 106);

  const narrow = computeFloatingMicPlacement({
    rect: { top: 100, left: 200, right: 280, bottom: 136, width: 80, height: 36 },
    isRtl: true,
    isTextarea: false,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(narrow.visible, true);
  assert.equal(narrow.top, 68);

  const offscreen = computeFloatingMicPlacement({
    rect: { top: -100, left: 200, right: 500, bottom: -60, width: 300, height: 40 },
    isRtl: true,
    isTextarea: false,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(offscreen.visible, false);
});
