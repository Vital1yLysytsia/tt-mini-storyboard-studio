import { z } from "zod";
import { Storyboard } from "../shared/types.ts";
import { AiError, type Ai, type AiErrorKind } from "./ai.ts";

// Interactions API: https://aistudio.google.com/docs/structured-output
const URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const TIMEOUT_MS = 90_000;

/** Схема з наших типів, без слів, яких немає в переліку підтриманих Gemini. Ці правила все одно перевіряє код. */
export function geminiSchema() {
  const schema = z.toJSONSchema(Storyboard, {
    override: ({ jsonSchema }) => {
      delete jsonSchema.minLength;
      delete jsonSchema.exclusiveMinimum;
      if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
    },
  });
  delete schema.$schema;
  return schema;
}

const Answer = z.object({
  status: z.string(),
  steps: z.array(
    z.looseObject({
      type: z.string(),
      content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ).default([]),
});

export function createGemini({ apiKey, model }: { apiKey: string | null; model: string }): Ai {
  const schema = geminiSchema();

  return {
    async ask(prompt, signal) {
      if (!apiKey) throw new AiError("noKey");
      // Інакше fetch не прийме заголовок, і це виглядало б як проблема зі зв'язком.
      if (!/^[\x21-\x7e]+$/.test(apiKey)) throw new AiError("badKey", "ключ містить недопустимі символи");

      let status: number;
      let body: string;
      try {
        const response = await fetch(URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey, "Api-Revision": "2026-05-20" },
          body: JSON.stringify({
            model,
            store: false,
            system_instruction: prompt.system,
            input: prompt.user,
            response_format: { type: "text", mime_type: "application/json", schema },
          }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
        status = response.status;
        body = await response.text();
      } catch (error) {
        if (signal.aborted) throw error;
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new AiError(timedOut ? "timeout" : "network", timedOut ? "немає відповіді вчасно" : `немає зв'язку: ${error}`);
      }

      if (status !== 200) {
        const detail = body.replaceAll(apiKey, "***").replace(/\s+/g, " ").slice(0, 300);
        throw new AiError(errorKind(status, body), `відповідь ${status}: ${detail}`);
      }
      return readText(body);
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

function readText(body: string): string {
  let answer: z.infer<typeof Answer>;
  try {
    answer = Answer.parse(JSON.parse(body));
  } catch {
    throw new AiError("other", "незнайома форма відповіді");
  }
  if (answer.status === "failed" || answer.status === "cancelled") throw new AiError("overloaded", `статус ${answer.status}`);
  // Обірваний чи порожній текст не пройде перевірку, і AI отримає його на виправлення.
  return answer.steps
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .map((part) => (part.type === "text" ? (part.text ?? "") : ""))
    .join("");
}
