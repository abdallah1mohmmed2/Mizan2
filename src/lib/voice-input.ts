import { parseSpokenNumber } from "./voice-parse";

export type VoiceFieldMode = "numeric" | "phone" | "search" | "append" | "text";

export interface VoiceTargetDescriptor {
  tagName: string;
  type?: string;
  inputMode?: string;
  placeholder?: string;
  ariaLabel?: string;
  role?: string;
  name?: string;
  disabled?: boolean;
  readOnly?: boolean;
  isContentEditable?: boolean;
  dataNoVoice?: string;
  dataVoiceMode?: string;
}

const EXCLUDED_INPUT_TYPES = new Set([
  "password",
  "hidden",
  "checkbox",
  "radio",
  "file",
  "range",
  "color",
  "date",
  "datetime-local",
  "month",
  "week",
  "time",
  "button",
  "submit",
  "reset",
  "image",
]);

/** Returns true when a form control or editable element can accept voice dictation. */
export function isVoiceTargetEligible(info: VoiceTargetDescriptor): boolean {
  if (info.disabled || info.readOnly) return false;
  if (info.dataNoVoice === "true") return false;
  const tag = info.tagName.toUpperCase();
  if (info.isContentEditable) return true;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  const type = (info.type || "text").toLowerCase();
  return !EXCLUDED_INPUT_TYPES.has(type);
}

/** Classifies a target field so spoken transcripts are normalized appropriately. */
export function detectVoiceFieldMode(info: VoiceTargetDescriptor): VoiceFieldMode {
  const explicit = info.dataVoiceMode?.toLowerCase();
  if (
    explicit === "numeric" ||
    explicit === "phone" ||
    explicit === "search" ||
    explicit === "append" ||
    explicit === "text"
  ) {
    return explicit;
  }

  const tag = info.tagName.toUpperCase();
  const type = (info.type || "text").toLowerCase();
  const inputMode = (info.inputMode || "").toLowerCase();
  const hint = `${info.placeholder || ""} ${info.ariaLabel || ""} ${info.name || ""}`.toLowerCase();

  if (type === "number" || inputMode === "decimal" || inputMode === "numeric") {
    return "numeric";
  }
  // Check search before phone so search boxes mentioning "رقم الهاتف" still accept names and text.
  if (
    type === "search" ||
    info.role === "searchbox" ||
    /بحث|ابحث|search|تصفية|filter/.test(hint)
  ) {
    return "search";
  }
  if (type === "tel" || /هاتف|جوال|موبايل|واتساب|phone|mobile|tel/.test(hint)) {
    return "phone";
  }
  if (
    tag === "TEXTAREA" ||
    info.isContentEditable ||
    /ملاحظ|بيان|وصف|تفاصيل|رسالة|عنوان|سؤال|memo|note|desc/.test(hint)
  ) {
    return "append";
  }
  return "text";
}

export function voiceModeLabelAr(mode: VoiceFieldMode): string {
  switch (mode) {
    case "numeric":
      return "رقم بالصوت";
    case "phone":
      return "رقم هاتف بالصوت";
    case "search":
      return "بحث بالصوت";
    case "append":
      return "إملاء صوتي";
    case "text":
      return "كتابة بالصوت";
  }
}

/** Strips trailing sentence punctuation that browsers sometimes append to short dictated phrases. */
export function cleanShortTranscript(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.،؛!?؟]+$/g, "")
    .trim();
}

/** Converts Arabic-Indic digits (٠-٩) to Western digits (0-9). */
export function toWesternDigits(raw: string): string {
  return raw.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Extracts a phone number string from spoken input, preserving an optional leading +. */
export function extractSpokenPhone(raw: string): string {
  const western = toWesternDigits(raw).trim();
  const hasPlus = western.startsWith("+") || western.startsWith("زائد");
  const digits = western.replace(/\D/g, "");
  if (!digits) return "";
  return hasPlus ? `+${digits}` : digits;
}

export interface FormatVoiceInputArgs {
  transcript: string;
  currentValue: string;
  mode: VoiceFieldMode;
  selectionStart?: number | null;
  selectionEnd?: number | null;
}

/** Formats a raw speech transcript and merges it cleanly into the target field value. */
export function formatVoiceTranscriptForMode({
  transcript,
  currentValue,
  mode,
  selectionStart,
  selectionEnd,
}: FormatVoiceInputArgs): { ok: boolean; value: string; inserted: string } {
  const raw = transcript.trim();
  if (!raw) return { ok: false, value: currentValue, inserted: "" };

  if (mode === "numeric") {
    const parsed = parseSpokenNumber(raw);
    if (parsed !== null && Number.isFinite(parsed)) {
      const s = String(parsed);
      return { ok: true, value: s, inserted: s };
    }
    const digits = toWesternDigits(raw).replace(/[^\d.]/g, "");
    if (!digits) return { ok: false, value: currentValue, inserted: "" };
    return { ok: true, value: digits, inserted: digits };
  }

  if (mode === "phone") {
    const phone = extractSpokenPhone(raw);
    if (!phone) return { ok: false, value: currentValue, inserted: "" };
    return { ok: true, value: phone, inserted: phone };
  }

  if (mode === "search") {
    const cleaned = cleanShortTranscript(raw);
    if (!cleaned) return { ok: false, value: currentValue, inserted: "" };
    return { ok: true, value: cleaned, inserted: cleaned };
  }

  const piece = mode === "text" ? cleanShortTranscript(raw) : raw.replace(/\s+/g, " ").trim();
  if (!piece) return { ok: false, value: currentValue, inserted: "" };

  // If user selected a range inside the field, replace that selection.
  if (
    typeof selectionStart === "number" &&
    typeof selectionEnd === "number" &&
    selectionEnd > selectionStart &&
    selectionStart >= 0 &&
    selectionEnd <= currentValue.length
  ) {
    const before = currentValue.slice(0, selectionStart);
    const after = currentValue.slice(selectionEnd);
    return { ok: true, value: `${before}${piece}${after}`, inserted: piece };
  }

  if (mode === "append") {
    const base = currentValue.trim();
    const next = base ? `${base} ${piece}` : piece;
    return { ok: true, value: next, inserted: piece };
  }

  // Regular short text field: replace cleanly so repeated dictations stay tidy.
  return { ok: true, value: piece, inserted: piece };
}

export interface MicRectLike {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** Computes viewport-clamped position for the floating inline mic inside the focused element. */
export function computeFloatingMicPlacement({
  rect,
  isRtl,
  isTextarea,
  viewportWidth,
  viewportHeight,
  buttonSize = 28,
}: {
  rect: MicRectLike;
  isRtl: boolean;
  isTextarea: boolean;
  viewportWidth: number;
  viewportHeight: number;
  buttonSize?: number;
}): { visible: boolean; top: number; left: number } {
  if (rect.width < 36 || rect.height < 22) {
    return { visible: false, top: 0, left: 0 };
  }
  if (rect.bottom < 0 || rect.top > viewportHeight || rect.right < 0 || rect.left > viewportWidth) {
    return { visible: false, top: 0, left: 0 };
  }

  const inset = 6;
  const outsideAbove = rect.width < 110;
  let top = outsideAbove
    ? rect.top - buttonSize - 4
    : isTextarea
      ? rect.top + inset
      : rect.top + (rect.height - buttonSize) / 2;

  let left = outsideAbove
    ? isRtl
      ? rect.left
      : rect.right - buttonSize
    : isRtl
      ? rect.left + inset
      : rect.right - buttonSize - inset;

  // Clamp safely within viewport boundaries.
  top = Math.max(4, Math.min(top, viewportHeight - buttonSize - 4));
  left = Math.max(4, Math.min(left, viewportWidth - buttonSize - 4));

  return { visible: true, top: Math.round(top), left: Math.round(left) };
}
