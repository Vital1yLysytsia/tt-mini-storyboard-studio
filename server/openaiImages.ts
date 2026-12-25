import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { imageRoute } from "../shared/api.ts";
import { RETRY_PAUSES, retrying } from "./ai.ts";
import { requestAi } from "./aiRequest.ts";
import type { Generate } from "./generation.ts";
import { picturePrompt } from "./picturePrompt.ts";
import { errorKind } from "./openai.ts";

// Image API: https://developers.openai.com/api/docs/guides/image-generation
const URL = "https://api.openai.com/v1/images/generations";
/** Найдешевші налаштування: приблизно $0.014 і 5 секунд за картинку. Для розкадровки цього досить. */
const LOOK = { size: "720x1280", quality: "low", complexity: "low", output_format: "jpeg", output_compression: 85 };

const Answer = z.object({
  data: z.array(z.object({ b64_json: z.string().min(1) })).min(1),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).nullish(),
});

type Options = { apiKey: string | null; model: string; folder: string; pauses?: number[] };

/** Справжня генерація. Картинку зберігаємо в себе: сервіс віддає її лише один раз. */
export function createOpenAiGenerate({ apiKey, model, folder, pauses = RETRY_PAUSES }: Options): Generate {
  return async (takeId, shot, characters, signal) => {
    const answer = await retrying(
      () =>
        requestAi(Answer, {
          url: URL,
          apiKey,
          headers: (key) => ({ Authorization: `Bearer ${key}` }),
          body: { model, prompt: picturePrompt(shot, characters), ...LOOK },
          signal,
          errorKind,
        }),
      signal,
      pauses,
    );
    if (answer.usage) console.log(`[Картинка] ${model}: ${answer.usage.input_tokens} токенів на вході, ${answer.usage.output_tokens} на виході`);
    const name = `${takeId}.jpg`;
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, name), Buffer.from(answer.data[0]!.b64_json, "base64"));
    return imageRoute(name);
  };
}
