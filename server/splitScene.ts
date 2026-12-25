import type { Character, Problem, Storyboard } from "../shared/types.ts";
import { AiError, aiErrorMessages, type Ai } from "./ai.ts";
import { checkAnswer, type Issue } from "./checks.ts";
import { correctionPrompt, firstPrompt } from "./prompt.ts";

/** Скільки разів AI може виправитися після першої відповіді. Разом до 3 відповідей. */
export const MAX_CORRECTIONS = 2;

export type SplitResult = { ok: true; storyboard: Storyboard } | { ok: false; problems: Problem[] };

type Options = {
  text: string;
  characters: Character[];
  ai: Ai;
  signal: AbortSignal;
  /** Перша відповідь уже є: далі перевіряємо й виправляємо. */
  onFirstAnswer?: () => void;
};

/** Запит → перевірка кодом → виправлення з точним переліком помилок → знову повна перевірка. */
export async function splitScene({ text, characters, ai, signal, onFirstAnswer }: Options): Promise<SplitResult> {
  let prompt = firstPrompt(text, characters);
  let issues: Issue[] = [];

  try {
    for (let attempt = 1; attempt <= 1 + MAX_CORRECTIONS; attempt++) {
      const answer = await ai.ask(prompt, signal);
      if (attempt === 1) onFirstAnswer?.();

      const result = checkAnswer(answer, text, characters);
      const label = `[AI] відповідь ${attempt} з ${1 + MAX_CORRECTIONS}`;
      if (result.ok) {
        console.log(`${label}: усе гаразд, шотів ${result.storyboard.shots.length}`);
        return result;
      }
      issues = result.issues;
      console.warn(`${label}: помилок ${issues.length}\n${issues.map((i) => `  - шот ${i.shot ?? "–"}: ${i.fix}`).join("\n")}`);
      prompt = correctionPrompt(text, characters, answer, issues);
    }
  } catch (error) {
    if (signal.aborted) throw error;
    console.error(`[AI] ${error instanceof AiError ? error.message : error}`);
    const kind = error instanceof AiError ? error.kind : "other";
    return { ok: false, problems: [{ shot: null, message: aiErrorMessages[kind] }] };
  }
  return { ok: false, problems: toProblems(issues) };
}

/** Без тексту для AI і без повторів: на один шот може бути кілька однакових зауважень про форму. */
function toProblems(issues: Issue[]): Problem[] {
  const unique = new Map(issues.map(({ fix: _fix, ...problem }) => [`${problem.shot}|${problem.message}|${problem.quote}`, problem]));
  return [...unique.values()];
}
