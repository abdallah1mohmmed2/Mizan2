import { GoogleGenAI } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export type GeminiClientResult =
  | { ok: true; ai: GoogleGenAI }
  | { ok: false; status: number; error: string };

/** Returns a server-side Gemini client configured strictly from process.env.GEMINI_API_KEY. */
export function getGeminiClient(): GeminiClientResult {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error:
        "مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير مهيأ على الخادم. أضف المفتاح في Settings > Secrets لتفعيل وكيل المبيعات الذكي.",
    };
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedKey = apiKey;
  }
  return { ok: true, ai: cachedClient };
}

/** Maps upstream Gemini SDK / HTTP errors to actionable HTTP status codes and Arabic messages. */
export function classifyGeminiError(err: unknown): { status: number; error: string } {
  const maybe = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    code?: string | number;
    body?: unknown;
    error?: unknown;
  } | null;
  const rawMsg = [
    maybe?.message ? String(maybe.message) : "",
    maybe?.body ? JSON.stringify(maybe.body) : "",
    maybe?.error ? JSON.stringify(maybe.error) : "",
  ]
    .filter(Boolean)
    .join(" ");
  const code = Number(maybe?.status ?? maybe?.statusCode ?? maybe?.code ?? 0);

  if (
    code === 401 ||
    code === 403 ||
    /api[_\s-]?key[_\s-]?(not valid|invalid|missing)|permission|unauthenticated|forbidden/i.test(rawMsg)
  ) {
    return {
      status: 403,
      error:
        "مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير صالح أو غير مضبوط. أضف مفتاحاً صالحاً في Settings > Secrets لتفعيل وكيل المبيعات الذكي.",
    };
  }
  if (code === 429 || /rate limit|quota|resource_exhausted/i.test(rawMsg)) {
    return {
      status: 429,
      error: "تم تجاوز الحد المؤقت لطلبات الذكاء الاصطناعي. انتظر لحظات ثم أعد المحاولة.",
    };
  }
  if (code === 400 || /invalid_argument|bad request/i.test(rawMsg)) {
    return {
      status: 400,
      error: "تعذر معالجة صيغة الطلب الحالية. جرّب إعادة صياغة الرسالة أو بدء محادثة جديدة.",
    };
  }
  return {
    status: 500,
    error: "حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي. أعد المحاولة أو استخدم الاستعلام المحلي.",
  };
}
