import { z } from "zod";
import { Storyboard } from "../shared/types.ts";
import { AiError, type AiErrorKind } from "./ai.ts";

const TIMEOUT_MS = 90_000;

/** Схема відповіді з наших типів, без слів, які розуміє не кожен сервіс. Ці правила все одно перевіряє код. */
export function answerSchema() {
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

type Options = {
  url: string;
  apiKey: string | null;
  headers: (apiKey: string) => Record<string, string>;
  body: unknown;
  signal: AbortSignal;
  /** Що означає невдала відповідь саме цього сервісу. */
  errorKind: (status: number, body: string) => AiErrorKind;
};

/** Надсилає запит до AI. Будь-який збій стає AiError, а ключ не потрапляє в повідомлення. */
export async function requestAi<T>(answer: z.ZodType<T>, { url, apiKey, headers, body, signal, errorKind }: Options): Promise<T> {
  if (!apiKey) throw new AiError("noKey");
  // Інакше fetch не прийме заголовок, і це виглядало б як проблема зі зв'язком.
  if (!/^[\x21-\x7e]+$/.test(apiKey)) throw new AiError("badKey", "ключ містить недопустимі символи");

  let status: number;
  let text: string;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers(apiKey) },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    if (signal.aborted) throw error;
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new AiError(timedOut ? "timeout" : "network", timedOut ? "немає відповіді вчасно" : `немає зв'язку: ${error}`);
  }

  if (status !== 200) {
    const detail = text.replaceAll(apiKey, "***").replace(/\s+/g, " ").slice(0, 300);
    throw new AiError(errorKind(status, text), `відповідь ${status}: ${detail}`);
  }
  try {
    return answer.parse(JSON.parse(text));
  } catch {
    throw new AiError("other", "незнайома форма відповіді");
  }
}
