import { setTimeout as pause } from "node:timers/promises";

export type Prompt = { system: string; user: string };

/** Усе, що решта коду знає про AI. У тестах тут підробка. */
export interface Ai {
  ask(prompt: Prompt, signal: AbortSignal): Promise<string>;
}

export type AiErrorKind = "noKey" | "badKey" | "noCredit" | "limit" | "overloaded" | "network" | "timeout" | "other";

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    detail: string = kind,
  ) {
    super(detail);
  }
}

/** Що побачить Аня: що сталося і що робити. Технічні подробиці йдуть лише в консоль. */
export const aiErrorMessages: Record<AiErrorKind, string> = {
  noKey: "AI ще не підключено: немає ключа. Попроси того, хто встановлював програму, додати ключ і запустити її знову.",
  badKey: "AI не прийняв ключ. Попроси того, хто встановлював програму, перевірити ключ або створити новий.",
  noCredit: "На рахунку AI закінчилися гроші або вичерпано ліміт витрат. Попроси того, хто встановлював програму, поповнити рахунок.",
  limit: "AI отримав забагато запитів, або на сьогодні вичерпано безкоштовний ліміт. Спробуй за кілька хвилин, а якщо не допоможе, то завтра.",
  overloaded: "AI зараз перевантажений. Твій текст збережено, спробуй ще раз за кілька хвилин.",
  network: "Немає зв'язку з AI. Перевір інтернет і спробуй ще раз.",
  timeout: "AI думав надто довго і не відповів. Спробуй ще раз або встав коротшу сцену.",
  other: "Не вдалося отримати відповідь від AI. Спробуй ще раз, а якщо не допоможе, покажи це тому, хто встановлював програму.",
};

/** Паузи перед повторами, мс. Скільки пауз, стільки й повторів. */
export const RETRY_PAUSES = [2_000, 6_000, 15_000];

// Після timeout не повторюємо: Аня вже чекала півтори хвилини.
const worthRetrying: AiErrorKind[] = ["network", "limit", "overloaded"];

/** Повтори через збій зв'язку. Окремо від виправлень: ті рахує splitScene. */
export function withRetries(
  ai: Ai,
  pauses = RETRY_PAUSES,
  sleep: (ms: number, signal: AbortSignal) => Promise<unknown> = (ms, signal) => pause(ms, undefined, { signal }),
): Ai {
  return {
    async ask(prompt, signal) {
      for (let retry = 0; ; retry++) {
        try {
          return await ai.ask(prompt, signal);
        } catch (error) {
          const ms = pauses[retry];
          if (ms === undefined || !(error instanceof AiError) || !worthRetrying.includes(error.kind)) throw error;
          console.warn(`[AI] ${error.message}. Повтор ${retry + 1} з ${pauses.length} через ${ms / 1000} с`);
          await sleep(ms, signal);
        }
      }
    },
  };
}
