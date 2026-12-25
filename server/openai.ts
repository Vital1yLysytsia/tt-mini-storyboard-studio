import { z } from "zod";
import { AiError, type Ai, type AiErrorKind } from "./ai.ts";
import { answerSchema, requestAi } from "./aiRequest.ts";

// Responses API: https://developers.openai.com/api/docs/guides/structured-outputs
const URL = "https://api.openai.com/v1/responses";
/** Запобіжник для гаманця: одна відповідь не може вийти довшою. Звичайній сцені вистачає з великим запасом. */
const MAX_OUTPUT_TOKENS = 16_000;

const Answer = z.object({
  status: z.string(),
  output: z.array(
    z.looseObject({
      type: z.string(),
      content: z
        .array(z.looseObject({ type: z.string(), text: z.string().optional(), refusal: z.string().optional() }))
        .nullish(),
    }),
  ),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).nullish(),
});

export function createOpenAi({ apiKey, model }: { apiKey: string | null; model: string }): Ai {
  const schema = answerSchema();
  return {
    async ask(prompt, signal) {
      const answer = await requestAi(Answer, {
        url: URL,
        apiKey,
        headers: (key) => ({ Authorization: `Bearer ${key}` }),
        body: {
          model,
          store: false,
          instructions: prompt.system,
          input: prompt.user,
          max_output_tokens: MAX_OUTPUT_TOKENS,
          text: { format: { type: "json_schema", name: "storyboard", strict: true, schema } },
        },
        signal,
        errorKind,
      });
      if (answer.usage) console.log(`[AI] ${model}: ${answer.usage.input_tokens} токенів на вході, ${answer.usage.output_tokens} на виході`);
      if (answer.status === "failed" || answer.status === "cancelled") throw new AiError("overloaded", `статус ${answer.status}`);

      const parts = answer.output.filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
      const refusal = parts.find((part) => part.type === "refusal");
      if (refusal) throw new AiError("other", `AI відмовився: ${refusal.refusal}`);
      // Обірваний чи порожній текст не пройде перевірку, і AI отримає його на виправлення.
      return parts.map((part) => (part.type === "output_text" ? (part.text ?? "") : "")).join("");
    },
  };
}

export function errorKind(status: number, body: string): AiErrorKind {
  // 429 буває і від поспіху, і від порожнього рахунку. Друге повтором не виправити.
  if (status === 429) return /insufficient_quota|credit_balance_exhausted|(spend|usage)_limit_exceeded/.test(body) ? "noCredit" : "limit";
  if (status === 408 || status >= 500) return "overloaded";
  if (status === 401 || status === 403) return "badKey";
  if (body.includes("moderation_blocked")) return "blocked";
  return "other";
}
