import { describe, expect, it } from "vitest";
import type { Shot, ShotDraft, Take } from "../../../shared/types.ts";
import {
  fillLevel,
  isStale,
  isStub,
  lengthLabel,
  problemsTitle,
  queueOrder,
  secondsSince,
  shownTake,
  splitProblem,
  toApprove,
  stateOf,
  summarize,
  withApprovals,
} from "./board.ts";

const T0 = "2026-01-01T10:00:00.000Z";
const at = (seconds: number) => new Date(Date.parse(T0) + seconds * 1000).toISOString();

const draft: ShotDraft = {
  n: 1,
  duration: 4,
  characters: ["maya"],
  action: "Maya waits",
  line: { speaker: "maya", text: "Then tell me." },
  setting: "Rooftop, evening",
  framing: "wide",
  outfits: [],
  extras: [],
};

let id = 0;
const take = (status: Take["status"], createdAt = T0): Take => {
  const base = { id: `t${++id}`, createdAt };
  const started = { startedAt: T0, source: draft };
  if (status === "queued") return { ...base, mode: "stub", status };
  if (status === "generating") return { ...base, ...started, mode: "stub", status };
  if (status === "ready") return { ...base, ...started, status, imageUrl: "https://picsum.photos/seed/a/360/640" };
  return { ...base, ...started, status, reason: "Не вийшло" };
};
const shot = (n: number, takes: Take[] = [], approved?: Take): Shot => ({
  ...draft,
  n,
  id: `s${n}`,
  takes,
  approvedTakeId: approved?.id ?? null,
});
const approvedShot = (n: number) => {
  const ready = take("ready");
  return shot(n, [ready], ready);
};

describe("стан шота", () => {
  it("визначається найважливішим дублем", () => {
    expect(stateOf(shot(1))).toBe("new");
    expect(stateOf(shot(1, [take("queued")]))).toBe("queued");
    expect(stateOf(shot(1, [take("failed"), take("generating")]))).toBe("generating");
    expect(stateOf(shot(1, [take("failed")]))).toBe("failed");
    expect(stateOf(shot(1, [take("ready"), take("generating")]))).toBe("ready");
    expect(stateOf(shot(1, [take("ready"), take("failed")]))).toBe("ready");
    expect(stateOf(approvedShot(1))).toBe("approved");
  });

  it("затвердження видно ще до відповіді сервера", () => {
    const ready = take("ready");
    const [shown] = withApprovals([shot(1, [ready])], { s1: ready.id });
    expect(stateOf(shown!)).toBe("approved");
  });
  it("зняте затвердження теж видно ще до відповіді сервера", () => {
    const ready = take("ready");
    const [shown] = withApprovals([shot(1, [ready], ready)], { s1: null });
    expect(stateOf(shown!)).toBe("ready");
  });
});

describe("який дубль видно на картці", () => {
  it("новий дубль у роботі, а потім він же готовий", () => {
    const [first, second] = [take("ready"), take("generating")];
    expect(shownTake(shot(1, [first, second]))).toBe(second);
    const done: Take = { ...take("ready"), id: second.id };
    expect(shownTake(shot(1, [first, done]))).toBe(done);
  });

  it("обраний у будь-якому стані: до старого можна повернутися, а невдачу видно", () => {
    const [first, second] = [take("ready"), take("generating")];
    expect(shownTake(shot(1, [first, second]), first.id)).toBe(first);
    const failed: Take = { ...take("failed"), id: second.id };
    expect(shownTake(shot(1, [first, failed]), second.id)).toBe(failed);
    expect(shownTake(shot(1, [first, failed]))).toBe(first);
  });

  it("затверджений, якщо вона не обрала інший", () => {
    const [first, second] = [take("ready"), take("ready")];
    expect(shownTake(shot(1, [first, second], second))).toBe(second);
    expect(shownTake(shot(1, [first, second], second), first.id)).toBe(first);
  });

  it("нічого, поки дублів немає", () => {
    expect(shownTake(shot(1, []))).toBeUndefined();
  });
});

describe("затвердити всі", () => {
  it("бере картинки, які видно, і не чіпає затверджені, невдалі та ті, що в роботі", () => {
    const [first, second] = [take("ready"), take("ready")];
    const shots = [shot(1, [first, second]), approvedShot(2), shot(3, [take("failed")]), shot(4, [take("ready"), take("generating")]), shot(5)];
    const id = shots[0]!.id;
    expect(toApprove(shots, {})).toEqual([{ shotId: id, takeId: second.id }]);
    expect(toApprove(shots, { [id]: first.id })).toEqual([{ shotId: id, takeId: first.id }]);
  });
});

describe("черга й час", () => {
  it("черга спільна для всіх шотів і йде за часом запуску", () => {
    const [late, early, same] = [take("queued", at(9)), take("queued", at(1)), take("queued", at(9))];
    const shots = [shot(1, [late]), shot(2, [take("ready"), early]), shot(3, [same])];
    expect(queueOrder(shots)).toEqual([early.id, late.id, same.id]);
  });

  it("секунди не бувають від'ємними, а смужка не переповнюється", () => {
    expect(secondsSince(at(5), Date.parse(T0))).toBe(0);
    expect(secondsSince(T0, Date.parse(at(7)) + 900)).toBe(7);
    expect(fillLevel(T0, Date.parse(at(10)))).toBe(50);
    expect(fillLevel(T0, Date.parse(at(60)))).toBe(100);
  });
});

describe("дубль за старим описом", () => {
  const ready = take("ready");
  it("помічає зміну дії, репліки й тривалості", () => {
    expect(isStale(shot(1), ready)).toBe(false);
    expect(isStale({ ...shot(1), action: "Maya stands" }, ready)).toBe(true);
    expect(isStale({ ...shot(1), duration: 5 }, ready)).toBe(true);
    expect(isStale({ ...shot(1), line: null }, ready)).toBe(true);
  });
  it("не чіпає дублі, де показувати нічого", () => {
    const changed = { ...shot(1), action: "Maya stands" };
    expect(isStale(changed, take("queued"))).toBe(false);
    expect(isStale(changed, take("failed"))).toBe(false);
  });
});

it("відрізняє заглушку від справжньої картинки", () => {
  const stub = take("ready");
  expect(isStub(stub)).toBe(true);
  expect(isStub({ ...stub, imageUrl: "/api/images/a.jpg" } as Take)).toBe(false);
  expect(isStub(take("queued"))).toBe(false);
});

describe("речення вгорі дошки", () => {
  const many = (n: number, make: (n: number) => Shot) => Array.from({ length: n }, (_, i) => make(i + 1));

  it("нова сцена", () => {
    const text = summarize(many(9, (n) => shot(n)));
    expect(text.headline).toBe("Сцену поділено на 9 шотів");
    expect(text.runAll).toBe("Згенерувати всі 9 шотів");
    expect(summarize(many(3, (n) => shot(n))).runAll).toBe("Згенерувати всі 3 шоти");
    expect(summarize([shot(1)]).runAll).toBe("Згенерувати шот");
  });

  it("каже, що робити і що в роботі", () => {
    const text = summarize([
      approvedShot(1),
      shot(2, [take("ready")]),
      shot(3, [take("ready"), take("queued")]),
      shot(4, [take("failed")]),
      shot(5, [take("generating")]),
    ]);
    expect(text.headline).toBe("1 з 5 шотів затверджено");
    expect(text.todo).toBe("Чекають на твоє затвердження шоти 2 і 3. Не вийшов шот 4, запусти його ще раз.");
    expect(text.rest).toBe(
      "Решта в роботі: 1 генерується, 1 чекає у черзі. Сторінку можна закрити, нічого не загубиться.",
    );
    expect(text.runAll).toBeNull();
  });

  it("коли поруч дві кнопки, лишає самі числа", () => {
    const text = summarize([shot(1, [take("ready")]), shot(2, [take("ready")]), shot(3, [take("generating")]), shot(4)]);
    expect(text).toMatchObject({
      todo: "Готові: 2 · Без картинки: 1",
      rest: "У роботі: 1 генерується",
      runAll: "Згенерувати решту: 1",
    });
  });

  it("коли все в роботі, нічого від неї не просить", () => {
    const text = summarize([shot(1, [take("generating")]), shot(2, [take("queued")])]);
    expect(text.todo).toBe("Поки що від тебе нічого не треба.");
    expect(text.rest).toMatch(/^У роботі: /);
    expect(text.runAll).toBeNull();
  });

  it("довгий перелік замінює числом", () => {
    expect(summarize(many(7, (n) => shot(n, [take("ready")]))).todo).toBe("Чекають на твоє затвердження 7 шотів.");
  });

  it("усе затверджено", () => {
    const text = summarize(many(12, approvedShot));
    expect(text).toMatchObject({ headline: "Усі 12 шотів затверджено", todo: "Сцену можна монтувати.", rest: "" });
    expect(summarize([approvedShot(1)]).headline).toBe("Єдиний шот затверджено");
  });

  it("рахує тривалість сцени", () => {
    expect(lengthLabel([{ ...shot(1), duration: 2.5 }, { ...shot(2), duration: 5 }])).toBe("2 шоти, 7,5 секунди");
  });
});

describe("чому сцену не розділено", () => {
  it("рахує шоти, а не помилки", () => {
    expect(problemsTitle([{ shot: 6, message: "а" }, { shot: 6, message: "б" }])).toBe("Один шот так і не склався");
    expect(problemsTitle([{ shot: 6, message: "а" }, { shot: 8, message: "б" }])).toBe("Два шоти так і не склалися");
    expect(problemsTitle([{ shot: null, message: "а" }])).toBe("Ось що завадило");
  });

  it("виділяє початок і не повторює номер шота", () => {
    expect(splitProblem({ shot: 6, message: "Репліка задовга. У ній 16 слів." })).toEqual({
      lead: "Шот 6. Репліка задовга.",
      rest: "У ній 16 слів.",
    });
    expect(splitProblem({ shot: 6, message: "Шот 6: репліка задовга" })).toEqual({ lead: "Шот 6:", rest: "репліка задовга" });
    expect(splitProblem({ shot: 6, message: "Шот триває 8 секунд." }).lead).toBe("Шот 6. Шот триває 8 секунд.");
    expect(splitProblem({ shot: null, message: "AI не відповів" }).lead).toBe("AI не відповів");
  });
});
