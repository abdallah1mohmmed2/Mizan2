const MODEL = "gemini-helium";
const FIREBASE_WEB_API_KEY = "AIzaSyDTpWGPHkUeSoQbq_-u2iaS4SdQKbU31zg";
const MAX_STEPS = 60;
const MAX_BODY_BYTES = 1_000_000;
const allowedLocalOrigins = new Set([
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
  "http://127.0.0.1:3210",
]);

function corsHeaders(origin) {
  const allowed = allowedLocalOrigins.has(origin) || /^https:\/\//i.test(origin);
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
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
    },
  );
  if (!response.ok) return false;
  const data = await response.json();
  return Array.isArray(data.users) && data.users.length === 1 && data.users[0].emailVerified !== false;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405, origin);
    if (!env.GEMINI_API_KEY || !FIREBASE_WEB_API_KEY) {
      return json({ ok: false, error: "خدمة الوكيل غير مهيأة على الخادم." }, 503, origin);
    }
    if (!allowedLocalOrigins.has(origin) && !/^https:\/\//i.test(origin)) {
      return json({ ok: false, error: "مصدر الطلب غير مسموح." }, 403, origin);
    }

    const authorization = request.headers.get("Authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (!token || token.length > 5000) {
      return json({ ok: false, error: "يجب تسجيل الدخول لاستخدام الوكيل." }, 401, origin);
    }
    try {
      if (!(await verifyFirebaseToken(token, FIREBASE_WEB_API_KEY))) {
        return json({ ok: false, error: "انتهت جلسة الدخول. سجّل الدخول مجدداً." }, 401, origin);
      }
    } catch {
      return json({ ok: false, error: "تعذر التحقق من جلسة الدخول." }, 503, origin);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) return json({ ok: false, error: "حجم الطلب كبير جداً." }, 413, origin);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "صيغة الطلب غير صالحة (JSON متوقع)." }, 400, origin);
    }
    const steps = Array.isArray(body?.steps) ? body.steps : [];
    if (!steps.length) return json({ ok: false, error: "قائمة الرسائل فارغة." }, 400, origin);
    if (steps.length > MAX_STEPS) return json({ ok: false, error: "تجاوزت المحادثة الحد الأقصى للخطوات. ابدأ محادثة جديدة." }, 400, origin);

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
      { type: "function", name: "search_customer", description: "البحث عن عميل بالاسم أو رقم الهاتف في قاعدة البيانات المحلية وجلب رصيده الحالي وحد الائتمان المتاح.", parameters: { type: "object", properties: { query: { type: "string", description: "اسم العميل أو جزء منه أو رقم هاتفه" } }, required: ["query"] } },
      { type: "function", name: "search_products", description: "البحث عن أصناف المخزون المحلية وجلب الرمز والسعر والكمية المتوفرة.", parameters: { type: "object", properties: { queries: { type: "array", items: { type: "string" } } }, required: ["queries"] } },
      { type: "function", name: "draft_sale_invoice", description: "تجهيز مسودة فاتورة بيع تفاعلية. تُحسب الأسعار والإجماليات برمجياً من قاعدة البيانات المحلية.", parameters: { type: "object", properties: { customerId: { type: "string" }, items: { type: "array", items: { type: "object", properties: { productCode: { type: "string" }, quantity: { type: "number" } }, required: ["productCode", "quantity"] } }, paymentType: { type: "string", enum: ["cash", "credit"] }, paidAmount: { type: "number" } }, required: ["items", "paymentType"] } },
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
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        const status = upstream.status === 429 ? 429 : upstream.status === 400 ? 400 : upstream.status === 401 || upstream.status === 403 ? 403 : 502;
        return json({ ok: false, error: status === 429
          ? "تم تجاوز الحد المؤقت لطلبات الذكاء الاصطناعي. انتظر لحظات ثم أعد المحاولة."
          : status === 403
            ? "مفتاح الذكاء الاصطناعي غير صالح أو لا يملك الصلاحية المطلوبة."
            : "حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي." }, status, origin);
      }
      const returnedSteps = Array.isArray(data.steps) ? data.steps : [];
      const functionCalls = returnedSteps.filter((step) => step.type === "function_call").map((call) => ({
        id: call.id || "",
        name: call.name || "",
        arguments: call.arguments || {},
      }));
      return json({
        ok: true,
        interactionId: data.id || null,
        outputText: data.output_text || "",
        steps: returnedSteps,
        functionCalls,
      }, 200, origin);
    } catch {
      return json({ ok: false, error: "تعذر الاتصال بخدمة الذكاء الاصطناعي. أعد المحاولة." }, 502, origin);
    }
  },
};
