import { z } from "zod";
import { AiError, type Ai, type AiErrorKind } from "./ai.ts";
import { answerSchema, requestAi } from "./aiRequest.ts";

// Interactions API: https://aistudio.google.com/docs/structured-output
const URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

const Answer = z.object({
  status: z.string(),
  steps: z
    .array(
      z.looseObject({
        type: z.string(),
        content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).optional(),
      }),
    )
    .default([]),
});

export function createGemini({ apiKey, model }: { apiKey: string | null; model: string }): Ai {
  const schema = answerSchema();
  return {
    async ask(prompt, signal) {
      const answer = await requestAi(Answer, {
        url: URL,
        apiKey,
        headers: (key) => ({ "x-goog-api-key": key, "Api-Revision": "2026-05-20" }),
        body: {
          model,
          store: false,
          system_instruction: prompt.system,
          input: prompt.user,
          response_format: { type: "text", mime_type: "application/json", schema },
        },
        signal,
        errorKind,
      });
      if (answer.status === "failed" || answer.status === "cancelled") throw new AiError("overloaded", `статус ${answer.status}`);
      // Обірваний чи порожній текст не пройде перевірку, і AI отримає його на виправлення.
      return answer.steps
        .filter((step) => step.type === "model_output")
        .flatMap((step) => step.content ?? [])
        .map((part) => (part.type === "text" ? (part.text ?? "") : ""))
        .join("");
    },
  };
}

function errorKind(status: number, body: string): AiErrorKind {
  if (status === 429) return "limit";
  if (status === 408 || status >= 500) return "overloaded";
  // На неправильний ключ Gemini насправді відповідає 400, хоча в документації 401.
  if (status === 401 || status === 403 || body.includes("API_KEY_INVALID")) return "badKey";
  return "other";
}
