import { MAX_GENERATION_SECONDS, MAX_PARALLEL } from "../../../shared/rules.ts";
import type { Problem, Shot, Take } from "../../../shared/types.ts";
import { formatNumber, joinList, plural, shotsCount } from "./words.ts";

export type ShotState = "approved" | "ready" | "generating" | "queued" | "failed" | "new";
export type ReadyTake = Extract<Take, { status: "ready" }>;

export const stateNames: Record<ShotState, string> = {
  approved: "Затверджено",
  ready: "Готово",
  generating: "Генерується",
  queued: "Чекає",
  failed: "Помилка",
  new: "Новий",
};

export const isReady = (take: Take): take is ReadyTake => take.status === "ready";

/** Дубль, який зараз у роботі. Сервер не дає запустити другий, тому він щонайбільше один. */
export const activeTake = (shot: Shot): Take | undefined =>
  shot.takes.find((take) => take.status === "generating" || take.status === "queued");

/** Готова картинка важливіша за новий дубль у роботі: з нею вже можна щось робити. */
export function stateOf(shot: Shot): ShotState {
  if (shot.approvedTakeId) return "approved";
  if (shot.takes.some(isReady)) return "ready";
  const active = activeTake(shot);
  if (active) return active.status;
  return shot.takes.length ? "failed" : "new";
}

/**
 * Який дубль показати на картці. Щойно запущений теж вважається обраним (див. BoardScreen).
 * Без вибору: затверджений, інакше той, що в роботі, інакше останній готовий, інакше просто останній.
 */
export function shownTake(shot: Shot, chosenId?: string): Take | undefined {
  const byId = (id?: string | null) => shot.takes.find((take) => take.id === id);
  return byId(chosenId) ?? byId(shot.approvedTakeId) ?? activeTake(shot) ?? shot.takes.findLast(isReady) ?? shot.takes.at(-1);
}

/**
 * Що затвердить кнопка для всіх: шоти, де ще нічого не затверджено, а на картці видно готову картинку.
 * Шот, на якому вона чекає новий дубль, не чіпаємо.
 */
export function toApprove(shots: Shot[], chosen: Record<string, string>) {
  return shots.flatMap((shot) => {
    const take = shot.approvedTakeId ? undefined : shownTake(shot, chosen[shot.id]);
    return take && isReady(take) ? [{ shotId: shot.id, takeId: take.id }] : [];
  });
}

/** Id дублів у черзі по порядку. Час може збігтися до мілісекунди, тоді вирішує порядок шотів. */
export const queueOrder = (shots: Shot[]): string[] =>
  shots
    .flatMap((shot) => shot.takes)
    .filter((take) => take.status === "queued")
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((take) => take.id);

export const secondsSince = (startedAt: string, now: number): number =>
  Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));

/** Наскільки заповнити смужку, у відсотках. */
export const fillLevel = (startedAt: string, now: number): number =>
  Math.min(100, (secondsSince(startedAt, now) / MAX_GENERATION_SECONDS) * 100);

/** Дубль зроблено (чи робиться) за описом, який відтоді змінили. */
export function isStale(shot: Shot, take: Take): boolean {
  if (take.status !== "ready" && take.status !== "generating") return false;
  const { source } = take;
  return (
    source.action !== shot.action ||
    source.duration !== shot.duration ||
    source.line?.text !== shot.line?.text ||
    source.line?.speaker !== shot.line?.speaker
  );
}

/** Що написати на місці картинки, поки її немає. */
export function takeMessage(take: Exclude<Take, ReadyTake>, queue: string[], now: number, othersInWork: boolean) {
  switch (take.status) {
    case "generating": {
      const seconds = secondsSince(take.startedAt, now);
      const late = seconds > MAX_GENERATION_SECONDS;
      return { head: `${seconds} с`, hint: late ? "ще трохи" : `буває до ${MAX_GENERATION_SECONDS} с` };
    }
    case "queued":
      return { head: `${queue.indexOf(take.id) + 1}-й`, hint: "у черзі" };
    case "failed":
      return {
        head: "Картинка не вийшла",
        hint: take.reason ?? (othersInWork ? "Таке буває. Решта шотів генерується далі" : "Таке буває. Спробуй ще раз"),
      };
  }
}

/** Затвердження видно одразу, ще до відповіді сервера. */
export const withApprovals = (shots: Shot[], approving: Record<string, string>): Shot[] =>
  shots.map((shot) => ({ ...shot, approvedTakeId: approving[shot.id] ?? shot.approvedTakeId }));

const MAX_LISTED = 5;

/** «шот 4», «шоти 4 і 5», а коли їх багато – «7 шотів», щоб речення не розросталось. */
const nameShots = (ns: number[]): string =>
  ns.length > MAX_LISTED ? shotsCount(ns.length) : `${ns.length > 1 ? "шоти" : "шот"} ${joinList(ns)}`;

/** Заголовок дошки і речення про те, що робити зараз. */
export function summarize(shots: Shot[]) {
  const total = shots.length;
  const numbers = (state: ShotState) => shots.filter((s) => stateOf(s) === state).map((s) => s.n);
  const ready = numbers("ready");
  const failed = numbers("failed");
  const fresh = numbers("new");
  const approved = numbers("approved").length;

  const takes = shots.flatMap((s) => s.takes);
  const generating = takes.filter((t) => t.status === "generating").length;
  const queued = takes.filter((t) => t.status === "queued").length;
  const work = [
    generating && `${generating} ${plural(generating, "генерується", "генеруються", "генеруються")}`,
    queued && `${queued} ${plural(queued, "чекає", "чекають", "чекають")} у черзі`,
  ].filter(Boolean);

  if (fresh.length === total) {
    return {
      headline: `Сцену поділено на ${shotsCount(total)}`,
      todo: "Переглянь описи, зміни, що не так, і запускай.",
      rest:
        total > MAX_PARALLEL
          ? "Одночасно генеруються три шоти, решта чекає своєї черги."
          : `Одна картинка генерується до ${MAX_GENERATION_SECONDS} секунд.`,
      short: "Переглянь описи й запускай",
      shortRest: "",
      runAll: total === 1 ? "Згенерувати шот" : `Згенерувати всі ${shotsCount(total)}`,
    };
  }

  const allDone = approved === total;
  const todo = [
    allDone && "Сцену можна монтувати.",
    ready.length && `${ready.length > 1 ? "Чекають" : "Чекає"} на твоє затвердження ${nameShots(ready)}.`,
    failed.length &&
      (failed.length > 1
        ? `Не вийшли ${nameShots(failed)}, запусти їх ще раз.`
        : `Не вийшов ${nameShots(failed)}, запусти його ще раз.`),
    fresh.length && `Ще без картинки ${nameShots(fresh)}.`,
  ].filter(Boolean);

  const counts = [
    ready.length && `Готові: ${ready.length}`,
    failed.length && `Не вийшли: ${failed.length}`,
    fresh.length && `Без картинки: ${fresh.length}`,
  ].filter(Boolean);

  const short = allDone ? "Сцену можна монтувати" : counts.join(" · ") || "Поки що нічого не треба";
  const shortRest = work.length ? `У роботі: ${work.join(", ")}` : "";
  // Поруч стоять дві кнопки, для речень місця немає: переносилися б і зсували картки.
  const crowded = fresh.length > 0 && ready.length > 1;

  return {
    headline: allDone
      ? total === 1
        ? "Єдиний шот затверджено"
        : `Усі ${shotsCount(total)} затверджено`
      : `${approved} з ${total} ${plural(total, "шота", "шотів", "шотів")} затверджено`,
    todo: crowded ? short : todo.join(" ") || "Поки що від тебе нічого не треба.",
    rest: crowded
      ? shortRest
      : work.length
        ? `${todo.length ? "Решта в роботі" : "У роботі"}: ${work.join(", ")}. Сторінку можна закрити, нічого не загубиться.`
        : "",
    // Для вузького екрана: самі числа, щоб уміститися в один-два рядки.
    short,
    shortRest,
    runAll: fresh.length ? `Згенерувати решту: ${fresh.length}` : null,
  };
}

export function lengthLabel(shots: Shot[]): string {
  const seconds = Math.round(shots.reduce((sum, s) => sum + s.duration, 0) * 10) / 10;
  return `${shotsCount(shots.length)}, ${formatNumber(seconds)} ${plural(seconds, "секунда", "секунди", "секунд")}`;
}

/** Заголовок над поясненнями, чому сцену не вдалося розділити. */
export function problemsTitle(problems: Problem[]): string {
  const count = new Set(problems.map((p) => p.shot)).size;
  if (problems.some((p) => p.shot === null)) return "Ось що завадило";
  if (count === 1) return "Один шот так і не склався";
  const words: Record<number, string> = { 2: "Два", 3: "Три", 4: "Чотири" };
  return `${words[count] ?? count} ${plural(count, "шот", "шоти", "шотів")} так і не склалися`;
}

/** Початок (до крапки чи двокрапки) виділяємо, решта звичайним текстом. */
export function splitProblem({ shot, message }: Problem): { lead: string; rest: string } {
  const [, lead = message, rest = ""] = message.match(/^(.+?[.!?:])\s+(.+)$/s) ?? [];
  const named = shot === null || /^шот\s+\d/i.test(message);
  return { lead: named ? lead : `Шот ${shot}. ${lead}`, rest };
}
