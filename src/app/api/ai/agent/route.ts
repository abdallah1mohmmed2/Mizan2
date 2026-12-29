import { NextRequest } from "next/server";
import { classifyGeminiError, getGeminiClient } from "@/lib/server/gemini";
import {
  SALES_AGENT_SYSTEM_INSTRUCTION,
  SALES_AGENT_TOOLS,
} from "@/services/ai/agentTools";

export const dynamic = "force-dynamic";

const MAX_STEPS_PER_REQUEST = 60;
const MODEL_ALIAS = "gemini-helium";

interface AgentRequestBody {
  steps?: unknown[];
}

export async function POST(request: NextRequest) {
  let body: AgentRequestBody;
  try {
    body = (await request.json()) as AgentRequestBody;
  } catch {
    return Response.json(
      { ok: false, error: "صيغة الطلب غير صالحة (JSON متوقع)." },
      { status: 400 },
    );
  }

  const steps = Array.isArray(body?.steps) ? body.steps : [];
  if (steps.length === 0) {
    return Response.json(
      { ok: false, error: "قائمة الرسائل فارغة." },
      { status: 400 },
    );
  }
  if (steps.length > MAX_STEPS_PER_REQUEST) {
    return Response.json(
      { ok: false, error: "تجاوزت المحادثة الحد الأقصى للخطوات. ابدأ محادثة جديدة." },
      { status: 400 },
    );
  }

  const clientRes = getGeminiClient();
  if (!clientRes.ok) {
    return Response.json(
      { ok: false, error: clientRes.error, code: "MISSING_API_KEY" },
      { status: clientRes.status },
    );
  }

  try {
    const interaction = await clientRes.ai.interactions.create({
      model: MODEL_ALIAS,
      store: false,
      system_instruction: SALES_AGENT_SYSTEM_INSTRUCTION,
      input: steps as Parameters<typeof clientRes.ai.interactions.create>[0]["input"],
      tools: SALES_AGENT_TOOLS,
    });

    const returnedSteps = interaction.steps ?? [];
    const functionCalls = returnedSteps
      .filter((step) => step.type === "function_call")
      .map((step) => {
        const fc = step as {
          type: "function_call";
          id?: string;
          name?: string;
          arguments?: Record<string, unknown>;
        };
        return {
          id: fc.id ?? "",
          name: fc.name ?? "",
          arguments: fc.arguments ?? {},
        };
      });

    return Response.json({
      ok: true,
      interactionId: interaction.id ?? null,
      outputText: interaction.output_text ?? "",
      steps: returnedSteps,
      functionCalls,
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    const maybe = err as { status?: number; message?: string } | null;
    console.error("[/api/ai/agent] Gemini error:", classified.status, maybe?.message ?? "unknown");
    return Response.json(
      { ok: false, error: classified.error },
      { status: classified.status },
    );
  }
}
