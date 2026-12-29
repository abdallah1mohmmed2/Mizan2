const MODEL = "gemini-helium";
const FIREBASE_WEB_API_KEY = "AIzaSyDTpWGPHkUeSoQbq_-u2iaS4SdQKbU31zg";
const MAX_STEPS = 60;
const MAX_BODY_BYTES = 1_000_000;
const UPSTREAM_TIMEOUT_MS = 25_000;

const LOCAL_LOOPBACK_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const CAPACITOR_ORIGIN_RE = /^(capacitor|ionic):\/\/localhost$/i;

function isAllowedOrigin(origin) {
  if (!origin) return false;
  return (
    LOCAL_LOOPBACK_RE.test(origin) ||
    CAPACITOR_ORIGIN_RE.test(origin) ||
    /^https:\/\//i.test(origin)
  );
}

function corsHeaders(origin) {
  const allowed = isAllowedOrigin(origin);
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(data, status, origin) {
  return Response.json(data, { status, headers: corsHeaders(origin) });
}

async function verifyFirebaseToken(token, apiKey) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) return { ok: false, reason: "invalid_token" };
  const data = await response.json();
  if (!Array.isArray(data.users) || data.users.length !== 1) {
    return { ok: false, reason: "invalid_token" };
  }
  if (data.users[0].emailVerified === false) {
    return { ok: false, reason: "unverified_email" };
  }
  return { ok: true };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const firebaseKey = env.FIREBASE_WEB_API_KEY || FIREBASE_WEB_API_KEY;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method === "GET" || request.method === "HEAD") {
      return json(
        {
          ok: true,
          service: "mizan-ai-agent",
          configured: Boolean(env.GEMINI_API_KEY),
        },
        200,
        origin,
      );
    }
    if (request.method !== "POST") {
      return json({ ok: false, error: "Method not allowed." }, 405, origin);
    }
    if (!env.GEMINI_API_KEY || !firebaseKey) {
      return json({ ok: false, error: "خدمة الوكيل غير مهيأة على الخادم." }, 503, origin);
    }
    if (origin && !isAllowedOrigin(origin)) {
      return json({ ok: false, error: "مصدر الطلب غير مسموح." }, 403, origin);
    }

    const authorization = request.headers.get("Authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (!token || token.length > 5000) {
      return json({ ok: false, error: "يجب تسجيل الدخول لاستخدام الوكيل." }, 401, origin);
    }
    try {
      const check = await verifyFirebaseToken(token, firebaseKey);
      if (!check.ok) {
        if (check.reason === "unverified_email") {
          return json({ ok: false, error: "يرجى التحقق من بريدك الإلكتروني قبل استخدام الوكيل." }, 403, origin);
        }
        return json({ ok: false, error: "انتهت جلسة الدخول. سجّل الدخول مجدداً." }, 401, origin);
      }
    } catch {
      return json({ ok: false, error: "تعذر التحقق من جلسة الدخول." }, 503, origin);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) {
      return json({ ok: false, error: "حجم الطلب كبير جداً." }, 413, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "صيغة الطلب غير صالحة (JSON متوقع)." }, 400, origin);
    }
    const steps = Array.isArray(body?.steps) ? body.steps : [];
    if (!steps.length) return json({ ok: false, error: "قائمة الرسائل فارغة." }, 400, origin);
    if (steps.length > MAX_STEPS) {
      return json({ ok: false, error: "تجاوزت المحادثة الحد الأقصى للخطوات. ابدأ محادثة جديدة." }, 400, origin);
    }

    const systemInstruction = `أنت وكيل مبيعات ومحاسبة ذكي داخل نظام «ميزان الذكي» (Local-First ERP).
مهمتك مساعدة التاجر أو الكاشير في تجهيز مسودات فواتير البيع بسرعة ودقة عالية باللغة العربية.
قواعد صارمة:
1. استخدم دائماً أداتي search_customer و search_products قبل ذكر أي عميل أو سعر أو رصيد أو كمية متوفرة.
2. لا تخترع الأسعار أو الأرصدة أو كميات المخزون أو إجماليات الفواتير. الإجمالي يُحسب برمجياً داخل draft_sale_invoice.
3. إذا لم يحدد المستخدم كمية أو كان الصنف غامضاً، اسأله قبل إنشاء المسودة.
4. إذا لم يحدد نوع الدفع مع وجود عميل، اسأله. أنواع الدفع cash أو credit فقط.
5. إذا لم يُعثر على العميل أو الصنف، أخبر المستخدم بوضوح.
6. اجعل الردود قصيرة وعملية بالعربية.
7. بعد إنشاء المسودة أخبر المستخدم أنها جاهزة للمراجعة والاعتماد.`;
    const tools = [
      {
        type: "function",
        name: "search_customer",
        description: "البحث عن عميل بالاسم أو رقم الهاتف في قاعدة البيانات المحلية وجلب رصيده الحالي وحد الائتمان المتاح.",
        parameters: {
          type: "object",
          properties: { query: { type: "string", description: "اسم العميل أو جزء منه أو رقم هاتفه" } },
          required: ["query"],
        },
      },
      {
        type: "function",
        name: "search_products",
        description: "البحث عن أصناف المخزون المحلية وجلب الرمز والسعر والكمية المتوفرة.",
        parameters: {
          type: "object",
          properties: { queries: { type: "array", items: { type: "string" } } },
          required: ["queries"],
        },
      },
      {
        type: "function",
        name: "draft_sale_invoice",
        description: "تجهيز مسودة فاتورة بيع تفاعلية. تُحسب الأسعار والإجماليات برمجياً من قاعدة البيانات المحلية.",
        parameters: {
          type: "object",
          properties: {
            customerId: { type: "string" },
            items: {
              type: "array",
              items: {
                type: "object",
                properties: { productCode: { type: "string" }, quantity: { type: "number" } },
                required: ["productCode", "quantity"],
              },
            },
            paymentType: { type: "string", enum: ["cash", "credit"] },
            paidAmount: { type: "number" },
          },
          required: ["items", "paymentType"],
        },
      },
    ];

    try {
      const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          model: MODEL,
          store: false,
          system_instruction: systemInstruction,
          input: steps,
          tools,
        }),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });

      let data = null;
      try {
        data = await upstream.json();
      } catch {
        return json({ ok: false, error: "استجابة غير صالحة من خدمة الذكاء الاصطناعي." }, 502, origin);
      }

      if (!upstream.ok) {
        const errText = JSON.stringify(data || "");
        const keyInvalid = /api[_\s-]?key[_\s-]?(not valid|invalid|missing)/i.test(errText);
        const status =
          keyInvalid || upstream.status === 401 || upstream.status === 403
            ? 403
            : upstream.status === 429
              ? 429
              : upstream.status === 400
                ? 400
                : 502;
        return json(
          {
            ok: false,
            error:
              status === 429
                ? "تم تجاوز الحد المؤقت لطلبات الذكاء الاصطناعي. انتظر لحظات ثم أعد المحاولة."
                : status === 403
                  ? "مفتاح الذكاء الاصطناعي غير صالح أو لا يملك الصلاحية المطلوبة."
                  : status === 400
                    ? "تعذر معالجة صيغة الطلب الحالية. جرّب إعادة صياغة الرسالة."
                    : "حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي.",
          },
          status,
          origin,
        );
      }

      const returnedSteps = Array.isArray(data?.steps) ? data.steps : [];
      const functionCalls = returnedSteps
        .filter((step) => step.type === "function_call")
        .map((call) => ({
          id: call.id || "",
          name: call.name || "",
          arguments: call.arguments || {},
        }));

      return json(
        {
          ok: true,
          interactionId: data?.id || null,
          outputText: data?.output_text || "",
          steps: returnedSteps,
          functionCalls,
        },
        200,
        origin,
      );
    } catch (err) {
      const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
      return json(
        {
          ok: false,
          error: timedOut
            ? "انتهت مهلة الاتصال بخدمة الذكاء الاصطناعي. أعد المحاولة."
            : "تعذر الاتصال بخدمة الذكاء الاصطناعي. أعد المحاولة.",
        },
        timedOut ? 504 : 502,
        origin,
      );
    }
  },
};
