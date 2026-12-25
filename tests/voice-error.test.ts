import test from "node:test";
import assert from "node:assert/strict";
import {
  VOICE_LANG_CANDIDATES,
  extractSpeechTranscript,
  getVoicePrecheckError,
  mapVoiceError,
  mapVoiceStartError,
  nextVoiceLang,
} from "../src/lib/voice-error";

test("nextVoiceLang walks Arabic fallback locales and stops at null", () => {
  assert.deepEqual(VOICE_LANG_CANDIDATES, ["ar-SA", "ar-EG", "ar"]);
  assert.equal(nextVoiceLang("ar-SA"), "ar-EG");
  assert.equal(nextVoiceLang("ar-EG"), "ar");
  assert.equal(nextVoiceLang("ar"), null);
  assert.equal(nextVoiceLang("ar-YE"), "ar-SA");
});

test("getVoicePrecheckError checks secure context, API support, and online state", () => {
  assert.equal(getVoicePrecheckError(true, { isSecureContext: true, isOnline: true }), null);
  assert.equal(getVoicePrecheckError(true, { isSecureContext: false })?.title, "الاتصال غير آمن للميكروفون");
  assert.equal(getVoicePrecheckError(false, { isSecureContext: true })?.kind, "info");
  assert.equal(getVoicePrecheckError(true, { isSecureContext: true, isOnline: false })?.title, "الإدخال الصوتي يحتاج اتصالاً بالإنترنت");
});

test("mapVoiceError distinguishes iframe/standalone, permissions, hardware, network, and no-speech", () => {
  assert.equal(mapVoiceError("aborted").shouldIgnore, true);
  assert.match(mapVoiceError("not-allowed", { inIframe: true }).title, /المعاينة/);
  assert.match(mapVoiceError("not-allowed", { inIframe: false }).title, /رفض/);
  assert.match(mapVoiceError("service-not-allowed", { inIframe: true }).detail, /تبويب مستقل/);
  assert.match(mapVoiceError("audio-capture").title, /ميكروفون/);
  assert.equal(mapVoiceError("no-speech").kind, "info");
  assert.match(mapVoiceError("network", { isOnline: false }).title, /الإنترنت/);
  assert.match(mapVoiceError("network", { isOnline: true }).title, /الاتصال/);
  assert.match(mapVoiceError("language-not-supported").title, /العربية/);
  assert.match(mapVoiceError("custom-code").detail, /custom-code/);
});

test("mapVoiceStartError maps DOMException names accurately", () => {
  assert.match(mapVoiceStartError({ name: "NotAllowedError" }, { inIframe: true }).title, /المعاينة/);
  assert.match(mapVoiceStartError({ name: "SecurityError" }).title, /رفض/);
  assert.match(mapVoiceStartError({ name: "NotFoundError" }).title, /ميكروفون/);
  assert.equal(mapVoiceStartError({ name: "InvalidStateError" }).kind, "info");
  assert.equal(mapVoiceStartError(new Error("boom")).title, "تعذر تشغيل الميكروفون");
});

test("extractSpeechTranscript respects resultIndex and picks first non-empty alternative", () => {
  assert.equal(extractSpeechTranscript(null), "");
  assert.equal(extractSpeechTranscript({ results: [] }), "");
  assert.equal(
    extractSpeechTranscript({
      resultIndex: 1,
      results: [
        Object.assign([{ transcript: "قديم" }], { isFinal: true }),
        Object.assign([{ transcript: "  " }, { transcript: " 3 سكر " }], { isFinal: true }),
      ],
    }),
    "3 سكر",
  );
  assert.equal(
    extractSpeechTranscript({
      resultIndex: 1,
      results: [
        Object.assign([{ transcript: "بيبسي" }], { isFinal: true }),
        Object.assign([{ transcript: "" }], { isFinal: true }),
      ],
    }),
    "بيبسي",
  );
});
