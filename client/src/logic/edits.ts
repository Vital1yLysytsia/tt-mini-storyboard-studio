import type { ShotEdit } from "../../../shared/api.ts";
import { countWords, lineFits, MAX_DURATION, maxWords } from "../../../shared/rules.ts";
import type { Line, ShotDraft } from "../../../shared/types.ts";
import { formatNumber, plural } from "./words.ts";

/** Те, що Аня набрала. Порожній текст репліки означає «репліки немає». */
export type Draft = { action?: string; duration?: number; line?: Line };

type Texts = Pick<ShotDraft, "action" | "duration" | "line">;

/**
 * Ділить набране на те, що вже можна зберегти, і те, що ще ні.
 * Репліка й тривалість перевіряються разом: одне обмежує друге.
 */
export function checkEdits(shot: Texts, draft: Draft, nameOf: (id: string) => string) {
  const edit: ShotEdit = {};
  const problems: { action?: string; line?: string } = {};

  if (draft.action !== undefined) {
    if (draft.action.trim()) edit.action = draft.action.trim();
    else problems.action = "Напиши, що відбувається. Без цього картинку не зробити.";
  }

  if (draft.duration !== undefined || draft.line) {
    const duration = draft.duration ?? shot.duration;
    const line = draft.line ?? shot.line;
    const text = line?.text.trim() ?? "";
    if (line && !lineFits(text, duration)) {
      problems.line = lineHint(text, duration, nameOf(line.speaker));
    } else {
      if (draft.duration !== undefined) edit.duration = duration;
      if (draft.line) edit.line = text ? { speaker: draft.line.speaker, text } : null;
    }
  }

  return { edit, problems };
}

/** Підказка під реплікою: скільки слів є і скільки встигнуть сказати. */
export function lineHint(text: string, duration: number, name: string): string {
  const words = countWords(text);
  const max = maxWords(duration);
  if (!words) return "Можна лишити порожнім, тоді в шоті ніхто не говорить.";
  const count = `${words} ${plural(words, "слово", "слова", "слів")}`;
  const time = `${formatNumber(duration)} ${plural(duration, "секунду", "секунди", "секунд")}`;
  if (lineFits(text, duration)) return `${count} із ${max} можливих за ${time}`;
  const advice = duration < MAX_DURATION ? "Скороти репліку або додай секунду." : "Скороти репліку.";
  return `Задовго: ${count}, а за ${time} ${name} встигне ${max}. ${advice}`;
}
