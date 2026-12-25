import { z } from "zod";
import { MAX_DURATION, MIN_DURATION, countWords, lineFits, maxWords } from "../shared/rules.ts";
import { ShotDraft, Storyboard, type Character, type Line, type Problem } from "../shared/types.ts";
import { checkDialogue } from "./dialogue.ts";

/** Одна помилка двома мовами: message читає Аня, fix отримує AI. */
export type Issue = Problem & { fix: string };

export type CheckResult = { ok: true; storyboard: Storyboard } | { ok: false; issues: Issue[] };

// Тривалість тут будь-яка: інакше через неї одну не дійшли б до решти правил, і AI дізнавався б про помилки по черзі.
const LooseStoryboard = Storyboard.extend({
  shots: z.array(ShotDraft.extend({ n: z.unknown(), duration: z.number() })).min(1),
});

const badAnswer = "AI відповів не так, як треба, і скласти список шотів не вдалося. Спробуй ще раз.";

/** Усі перевірки відповіді AI. Повертає одразу всі знайдені помилки. */
export function checkAnswer(answer: string, scene: string, characters: Character[]): CheckResult {
  let json: unknown;
  try {
    json = JSON.parse(answer);
  } catch {
    return { ok: false, issues: [{ shot: null, message: badAnswer, fix: "The answer is empty, cut off or not valid JSON." }] };
  }

  const parsed = LooseStoryboard.safeParse(json);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map(formIssue) };

  // Нумеруємо самі: порядок у списку і є порядком шотів.
  const shots = parsed.data.shots.map((shot, i) => ({ ...shot, n: i + 1 }));
  const issues = [...shots.flatMap((shot) => checkShot(shot, characters)), ...checkDialogue(shots, scene, characters)];
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, storyboard: Storyboard.parse({ ...parsed.data, shots }) };
}

function formIssue(issue: z.core.$ZodIssue): Issue {
  const [list, index, ...field] = issue.path;
  const shot = list === "shots" && typeof index === "number" ? index + 1 : null;
  return {
    shot,
    message: shot === null ? badAnswer : "AI описав цей шот не повністю.",
    fix: `Wrong format at "${(shot === null ? issue.path : field).join(".")}": ${issue.message}`,
  };
}

/** Правила одного шота. Ті самі для відповіді AI і для правок Ані. */
export function checkShot(
  shot: Pick<ShotDraft, "n" | "duration" | "characters" | "outfits"> & { line: Line | null },
  characters: Character[],
): Issue[] {
  const issues: Issue[] = [];
  const add = (message: string, fix: string, quote?: string) =>
    issues.push({ shot: shot.n, message, fix, ...(quote ? { quote } : {}) });
  const ids = characters.map((character) => character.id);
  const allowed = `Allowed ids: ${ids.join(", ")}.`;
  const { duration, line } = shot;

  const durationOk = duration >= MIN_DURATION && duration <= MAX_DURATION;
  if (!durationOk) {
    add(
      `Шот триває ${seconds(duration)}, а має бути від ${MIN_DURATION} до ${MAX_DURATION}.`,
      `Duration is ${duration}, it must be from ${MIN_DURATION} to ${MAX_DURATION} seconds.`,
    );
  }

  const strangers = new Set([...shot.characters, ...shot.outfits.map((o) => o.character)].filter((id) => !ids.includes(id)));
  for (const id of strangers) {
    add(`У шоті є «${id}», а такого персонажа немає у списку.`, `"${id}" is not in the character list; describe such people in "extras". ${allowed}`);
  }
  if (line && !ids.includes(line.speaker)) {
    add(
      `Репліку говорить «${line.speaker}», а такого персонажа немає у списку.`,
      `Speaker "${line.speaker}" is not in the character list; move these words to "action". ${allowed}`,
      line.text,
    );
  }

  // Якщо тривалість неправильна, рахуємо від найближчої дозволеної.
  const usable = Math.min(Math.max(duration, MIN_DURATION), MAX_DURATION);
  if (line && !lineFits(line.text, usable)) {
    const words = countWords(line.text);
    add(
      `Репліка задовга: ${plural(words, "слово", "слова", "слів")}, а за ${seconds(usable, true)} встигнуть сказати ${maxWords(usable)}.`,
      `The line has ${words} words, but only ${maxWords(usable)} fit in ${usable} s. Lengthen the shot (up to ${MAX_DURATION} s) or split the line over more shots; do not shorten it.`,
      line.text,
    );
  }
  return issues;
}

function plural(count: number, one: string, few: string, many: string): string {
  const shown = String(count).replace(".", ",");
  if (!Number.isInteger(count)) return `${shown} ${few}`;
  const tens = count % 100;
  const units = count % 10;
  if (units === 1 && tens !== 11) return `${shown} ${one}`;
  if (units >= 2 && units <= 4 && (tens < 12 || tens > 14)) return `${shown} ${few}`;
  return `${shown} ${many}`;
}

const seconds = (count: number, accusative = false) => plural(count, accusative ? "секунду" : "секунда", "секунди", "секунд");
