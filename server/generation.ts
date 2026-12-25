import { setTimeout as pause } from "node:timers/promises";
import { MAX_GENERATION_SECONDS, MIN_GENERATION_SECONDS } from "../shared/rules.ts";
import type { Character, ShotDraft } from "../shared/types.ts";
import type { AiErrorKind } from "./ai.ts";

const FAILURE_RATE = 0.2;

/** Повертає адресу картинки або кидає помилку. */
export type Generate = (takeId: string, shot: ShotDraft, characters: Character[], signal: AbortSignal) => Promise<string>;

/** Коли просто спробувати ще раз не допоможе, Аня має знати чому. Коротко: це напис на місці картинки. */
export const pictureProblems: Partial<Record<AiErrorKind, string>> = {
  noKey: "AI ще не підключено: немає ключа",
  badKey: "AI не прийняв ключ. Його треба перевірити",
  noCredit: "На рахунку AI закінчилися гроші",
  limit: "Забагато запитів. Спробуй за кілька хвилин",
  blocked: "AI відмовився це малювати. Зміни опис шота",
};

/** Вдає справжню генерацію: довго працює і приблизно кожен п'ятий раз падає. */
export function createFakeGenerate({
  random = Math.random,
  sleep = (ms: number, signal: AbortSignal): Promise<unknown> => pause(ms, undefined, { signal }),
} = {}): Generate {
  return async (takeId, _shot, _characters, signal) => {
    const seconds = MIN_GENERATION_SECONDS + random() * (MAX_GENERATION_SECONDS - MIN_GENERATION_SECONDS);
    await sleep(seconds * 1000, signal);
    if (random() < FAILURE_RATE) throw new Error("випадкова невдача, як у справжньої генерації");
    return `https://picsum.photos/seed/${takeId}/360/640`;
  };
}
