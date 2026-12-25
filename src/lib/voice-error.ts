export const VOICE_LANG_CANDIDATES = ["ar-SA", "ar-EG", "ar"] as const;

export interface VoiceErrorContext {
  inIframe?: boolean;
  isSecureContext?: boolean;
  isOnline?: boolean;
}

export interface VoiceErrorFeedback {
  kind: "warn" | "info";
  title: string;
  detail: string;
  shouldIgnore?: boolean;
}

export interface SpeechResultAlternativeLike {
  transcript?: string;
}

export interface SpeechResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechResultAlternativeLike | undefined;
}

export interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results?: ArrayLike<SpeechResultLike | undefined>;
}

/** Returns the next fallback Arabic BCP-47 locale after a language-not-supported error, or null. */
export function nextVoiceLang(currentLang: string): string | null {
  const idx = VOICE_LANG_CANDIDATES.indexOf(
    currentLang as (typeof VOICE_LANG_CANDIDATES)[number],
  );
  if (idx === -1) return VOICE_LANG_CANDIDATES[0];
  return idx + 1 < VOICE_LANG_CANDIDATES.length ? VOICE_LANG_CANDIDATES[idx + 1] : null;
}

/** Checks whether the runtime cannot start Web Speech API before invoking start(). */
export function getVoicePrecheckError(
  hasSpeechApi: boolean,
  ctx: VoiceErrorContext = {},
): VoiceErrorFeedback | null {
  if (ctx.isSecureContext === false) {
    return {
      kind: "warn",
      title: "الاتصال غير آمن للميكروفون",
      detail: "افتح التطبيق عبر HTTPS أو localhost لتفعيل الإدخال الصوتي.",
    };
  }
  if (!hasSpeechApi) {
    return {
      kind: "info",
      title: "الإدخال الصوتي غير مدعوم في هذا المتصفح",
      detail: "يعمل عبر Chrome / Edge، أو استخدم ميكروفون لوحة المفاتيح داخل الحقل.",
    };
  }
  if (ctx.isOnline === false) {
    return {
      kind: "warn",
      title: "الإدخال الصوتي يحتاج اتصالاً بالإنترنت",
      detail: "خدمة تحويل الكلام لنص غير متاحة دون اتصال؛ يمكنك الكتابة أو استخدام إملاء لوحة المفاتيح.",
    };
  }
  return null;
}

/** Maps a SpeechRecognitionErrorEvent code and runtime context to actionable Arabic feedback. */
export function mapVoiceError(
  code?: string,
  ctx: VoiceErrorContext = {},
): VoiceErrorFeedback {
  const normalized = (code || "").trim().toLowerCase();

  switch (normalized) {
    case "aborted":
      return {
        kind: "info",
        title: "",
        detail: "",
        shouldIgnore: true,
      };

    case "not-allowed":
      return {
        kind: "warn",
        title: ctx.inIframe
          ? "الميكروفون محجوب داخل نافذة المعاينة"
          : "تم رفض إذن الميكروفون",
        detail: ctx.inIframe
          ? "افتح التطبيق في تبويب مستقل، أو اسمح للميكروفون، أو استخدم إملاء لوحة المفاتيح."
          : "اضغط أيقونة الإعدادات بجانب عنوان الموقع واسمح بالوصول إلى الميكروفون ثم حاول مجدداً.",
      };

    case "service-not-allowed":
      return {
        kind: "warn",
        title: "خدمة التعرف على الصوت غير مسموح بها",
        detail: ctx.inIframe
          ? "افتح التطبيق في تبويب مستقل أو استخدم ميكروفون لوحة المفاتيح داخل الحقل."
          : "تحقق من إعدادات المتصفح أو جرّب فتح التطبيق في Chrome / Edge.",
      };

    case "audio-capture":
      return {
        kind: "warn",
        title: "لم يُعثر على ميكروفون جاهز",
        detail: "تأكد من توصيل الميكروفون، ومنح الجهاز والمتصفح إذن الصوت، وأنه غير مستخدم ببرنامج آخر.",
      };

    case "no-speech":
      return {
        kind: "info",
        title: "لم يُلتقط صوت واضح",
        detail: "اضغط زر الميكروفون وتحدث مباشرة بوضوح قرب الميكروفون.",
      };

    case "network":
      if (ctx.isOnline === false) {
        return {
          kind: "warn",
          title: "الإدخال الصوتي يحتاج اتصالاً بالإنترنت",
          detail: "خدمة تحويل الكلام لنص غير متاحة دون اتصال؛ يمكنك الكتابة أو استخدام إملاء لوحة المفاتيح.",
        };
      }
      return {
        kind: "warn",
        title: "تعذر الاتصال بخدمة التعرف على الصوت",
        detail: "تأكد من استقرار الإنترنت أو جرّب Chrome / Edge، أو استخدم ميكروفون لوحة المفاتيح.",
      };

    case "language-not-supported":
      return {
        kind: "warn",
        title: "اللغة العربية غير مدعومة للتعرف الصوتي هنا",
        detail: "جرّب فتح التطبيق في Chrome / Edge أو استخدم ميكروفون لوحة المفاتيح.",
      };

    default:
      return {
        kind: "warn",
        title: "تعذر التقاط الصوت",
        detail: ctx.inIframe
          ? "جرّب فتح التطبيق في تبويب مستقل والسماح للميكروفون، أو استخدم إملاء لوحة المفاتيح."
          : normalized
            ? `تأكد من إذن الميكروفون واتصال الإنترنت ثم حاول مجدداً (${normalized}).`
            : "تأكد من إذن الميكروفون واتصال الإنترنت ثم حاول مجدداً.",
      };
  }
}

/** Maps a synchronous exception thrown by SpeechRecognition.start() to Arabic feedback. */
export function mapVoiceStartError(
  err: unknown,
  ctx: VoiceErrorContext = {},
): VoiceErrorFeedback {
  const name =
    err && typeof err === "object" && "name" in err && typeof err.name === "string"
      ? err.name
      : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return mapVoiceError("not-allowed", ctx);
  }
  if (name === "NotFoundError") {
    return mapVoiceError("audio-capture", ctx);
  }
  if (name === "InvalidStateError") {
    return {
      kind: "info",
      title: "الميكروفون يعمل حالياً",
      detail: "انتظر لحظة أو اضغط مرة أخرى لإعادة المحاولة.",
    };
  }
  return {
    kind: "warn",
    title: "تعذر تشغيل الميكروفون",
    detail: ctx.inIframe
      ? "جرّب فتح التطبيق في تبويب مستقل والسماح للميكروفون، أو استخدم إملاء لوحة المفاتيح."
      : "تأكد من إذن الميكروفون في المتصفح ثم حاول مجدداً.",
  };
}

/**
 * Extracts the best transcript from a Web Speech API result event,
 * safely respecting non-zero resultIndex and multiple alternatives.
 */
export function extractSpeechTranscript(event: SpeechRecognitionEventLike | null | undefined): string {
  const results = event?.results;
  if (!results || typeof results.length !== "number" || results.length === 0) return "";

  const startIdx =
    typeof event?.resultIndex === "number" && event.resultIndex >= 0 && event.resultIndex < results.length
      ? event.resultIndex
      : 0;

  const collectFrom = (from: number): string => {
    const parts: string[] = [];
    for (let i = from; i < results.length; i++) {
      const res = results[i];
      if (!res || typeof res.length !== "number" || res.length === 0) continue;
      let picked = "";
      for (let a = 0; a < res.length; a++) {
        const candidate = res[a]?.transcript?.trim() ?? "";
        if (candidate) {
          picked = candidate;
          break;
        }
      }
      if (picked) parts.push(picked);
    }
    return parts.join(" ").trim();
  };

  return collectFrom(startIdx) || (startIdx > 0 ? collectFrom(0) : "");
}
