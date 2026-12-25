import { setTimeout as pause } from "node:timers/promises";
import { MAX_GENERATION_SECONDS, MIN_GENERATION_SECONDS } from "../shared/rules.ts";

const FAILURE_RATE = 0.2;

/** Повертає адресу картинки або кидає помилку. */
export type Generate = (takeId: string, signal: AbortSignal) => Promise<string>;

/** Вдає справжню генерацію: довго працює і приблизно кожен п'ятий раз падає. */
export function createFakeGenerate({
  random = Math.random,
  sleep = (ms: number, signal: AbortSignal): Promise<unknown> => pause(ms, undefined, { signal }),
} = {}): Generate {
  return async (takeId, signal) => {
    const seconds = MIN_GENERATION_SECONDS + random() * (MAX_GENERATION_SECONDS - MIN_GENERATION_SECONDS);
    await sleep(seconds * 1000, signal);
    if (random() < FAILURE_RATE) throw new Error("випадкова невдача, як у справжньої генерації");
    return `https://picsum.photos/seed/${takeId}/360/640`;
  };
}
