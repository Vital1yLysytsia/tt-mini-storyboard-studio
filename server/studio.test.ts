import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board, Take } from "../shared/types.ts";
import { AiError, type Ai } from "./ai.ts";
import { characters } from "./characters.ts";
import { createFakeGenerate, type Generate } from "./generation.ts";
import { Store } from "./store.ts";
import { Studio } from "./studio.ts";
import { draft, fakeAi, goodStoryboard, manualGenerate, sampleScene, tick } from "./testing.ts";

let folder: string;
let file: string;
let opened: Store[] = [];

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "board-"));
  file = path.join(folder, "board.json");
  for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(async () => {
  await Promise.all(opened.map((store) => store.flush()));
  opened = [];
  await rm(folder, { recursive: true, force: true });
});

const takesOf = (board: Board) => board.shots.flatMap((shot) => shot.takes);
const count = (board: Board, status: Take["status"]) => takesOf(board).filter((take) => take.status === status).length;

async function open(generate: Generate, ai: Ai = fakeAi(goodStoryboard())) {
  const store = await Store.open(file, characters);
  opened.push(store);
  return { store, studio: new Studio(store, ai, { stub: generate, real: generate }) };
}

async function ready() {
  const generation = manualGenerate();
  const { store, studio } = await open(generation.generate);
  studio.split(sampleScene);
  await vi.waitFor(() => expect(store.board.scene.status).toBe("ready"));
  const shot = (i: number) => store.board.shots[i]!;
  return { ...generation, store, studio, shot };
}

describe("черга генерацій", () => {
  it("з 9 шотів одночасно працюють 3, а невдачі не зупиняють решту", async () => {
    const { studio, store, started, active, finish, peak } = await ready();
    studio.generateAll();
    const order = takesOf(store.board).map((take) => take.id);
    expect([count(store.board, "generating"), count(store.board, "queued")]).toEqual([3, 6]);

    for (let done = 0; active.size > 0; done++) {
      const [next] = active.keys();
      await finish(next!, done % 3 !== 0);
      expect(count(store.board, "generating")).toBe(Math.min(3, 9 - done - 1));
    }
    expect([count(store.board, "ready"), count(store.board, "failed")]).toEqual([6, 3]);
    expect(peak()).toBe(3);
    expect(started).toEqual(order);
  });

  it("подвійні натискання не додають зайвих дублів", async () => {
    const { studio, store, shot, finish } = await ready();
    studio.generateAll();
    studio.generateAll();
    studio.generateAgain(shot(0).id);
    studio.generateAgain(shot(8).id);
    expect(takesOf(store.board)).toHaveLength(9);

    await finish(shot(0).takes[0]!.id);
    studio.generateAgain(shot(0).id);
    studio.generateAll();
    expect(shot(0).takes.map((take) => take.status)).toEqual(["ready", "queued"]);
    expect(takesOf(store.board)).toHaveLength(10);
  });

  it("правка під час очікування потрапляє в дубль, під час генерації вже ні", async () => {
    const { studio, shot, finish } = await ready();
    studio.generateAll();
    studio.edit(shot(0).id, { action: "пізно" });
    studio.edit(shot(3).id, { action: "вчасно" });
    await finish(shot(0).takes[0]!.id);
    expect(shot(0).takes[0]).toMatchObject({ status: "ready", source: { action: "Maya waits at a corner table" } });
    expect(shot(3).takes[0]).toMatchObject({ status: "generating", source: { action: "вчасно" } });
    expect(shot(3).takes[0]).not.toHaveProperty("source.takes");
  });

  it("пояснює невдачу лише тоді, коли повтор не допоможе", async () => {
    const failures = [new AiError("noCredit"), new Error("збій")];
    const { studio, store } = await open(async () => Promise.reject(failures.shift() ?? new Error("збій")));
    studio.split(sampleScene);
    await vi.waitFor(() => expect(store.board.scene.status).toBe("ready"));
    studio.generateAll();
    await vi.waitFor(() => expect(count(store.board, "failed")).toBe(9));
    const reasons = takesOf(store.board).map((take) => take.status === "failed" && take.reason);
    expect(reasons.slice(0, 2)).toEqual(["На рахунку AI закінчилися гроші", null]);
  });

  it("нова сцена зупиняє старі генерації та звільняє всі місця", async () => {
    const { studio, store, active } = await ready();
    studio.generateAll();
    expect(studio.newScene()).toMatchObject({ scene: { status: "empty" }, shots: [] });
    await tick();
    expect(active.size).toBe(0);
    expect(store.board.shots).toEqual([]);
  });
});

describe("заглушки і справжні картинки", () => {
  const openBoth = async (realAvailable: boolean) => {
    const [stub, real] = [manualGenerate(), manualGenerate()];
    const store = await Store.open(file, characters, realAvailable);
    opened.push(store);
    const studio = new Studio(store, fakeAi(goodStoryboard()), { stub: stub.generate, real: real.generate });
    return { store, studio, stub, real };
  };

  it("перемикач діє на нові дублі, а ті, що в черзі, лишаються у своєму режимі", async () => {
    const { store, studio, stub, real } = await openBoth(true);
    studio.split(sampleScene);
    await vi.waitFor(() => expect(store.board.scene.status).toBe("ready"));
    studio.generateAll();
    studio.choosePictures("real");
    while (stub.active.size > 0) await stub.finish([...stub.active.keys()][0]!);
    expect([stub.started.length, real.started.length]).toEqual([9, 0]);

    studio.generateAgain(store.board.shots[0]!.id);
    expect([stub.started.length, real.started.length]).toEqual([9, 1]);
  });

  it("вибір і режим обірваного дубля переживають перезапуск", async () => {
    const before = await openBoth(true);
    before.studio.split(sampleScene);
    await vi.waitFor(() => expect(before.store.board.scene.status).toBe("ready"));
    before.studio.choosePictures("real");
    before.studio.generateAgain(before.store.board.shots[0]!.id);
    before.studio.choosePictures("stub");
    await before.store.flush();

    const { store, studio, stub, real } = await openBoth(true);
    expect(store.board.pictures).toEqual({ mode: "stub", realAvailable: true });
    studio.resume();
    expect([stub.started.length, real.started.length]).toEqual([0, 1]);
  });

  it("без ключа справжні не вмикаються, а збережений вибір повертається до заглушок", async () => {
    const before = await openBoth(true);
    before.studio.choosePictures("real");
    await before.store.flush();

    const { store, studio } = await openBoth(false);
    expect(store.board.pictures).toEqual({ mode: "stub", realAvailable: false });
    expect(() => studio.choosePictures("real")).toThrow("потрібен ключ OpenAI");
  });

  it("дошка, збережена до появи перемикача, відкривається", async () => {
    const before = await ready();
    await before.store.flush();
    const { pictures: _, ...old } = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify(old));

    const { store } = await openBoth(true);
    expect(store.board.shots).toHaveLength(9);
    expect(store.board.pictures).toEqual({ mode: "stub", realAvailable: true });
  });
});

describe("поділ і нова сцена", () => {
  it("запізніла відповідь AI не потрапляє на нову дошку", async () => {
    const answers: ((text: string) => void)[] = [];
    const ai: Ai = { ask: () => new Promise((resolve) => answers.push(resolve)) };
    const { studio, store } = await open(manualGenerate().generate, ai);
    studio.split("перша");
    expect(() => studio.split("перша")).toThrow("вже ділить");
    studio.newScene();
    studio.split("MAYA waits.");
    answers[0]!(JSON.stringify(goodStoryboard()));
    await tick();
    expect(store.board.scene).toEqual({ status: "splitting", text: "MAYA waits.", step: "splitting" });
    answers[1]!(JSON.stringify(goodStoryboard()));
    await tick();
    expect(store.board.scene).toMatchObject({ status: "ready", text: "MAYA waits." });
  });
});

describe("збереження", () => {
  it("після перезапуску все на місці, а обірвані генерації починаються знову першими", async () => {
    const before = await ready();
    before.studio.generateAll();
    const [first, second, third, fourth] = before.started.concat(takesOf(before.store.board).slice(3).map((take) => take.id));
    await before.finish(first!);
    before.studio.approve([{ shotId: before.shot(0).id, takeId: first! }]);
    await before.store.flush();

    const generation = manualGenerate();
    const { store, studio } = await open(generation.generate);
    expect(store.board.shots[0]).toEqual(before.shot(0));
    expect(count(store.board, "generating")).toBe(0);
    studio.resume();
    expect(generation.started).toEqual([second, third, fourth]);
  });

  it("обірваний поділ починається знову", async () => {
    const never: Ai = { ask: () => new Promise(() => {}) };
    const before = await open(manualGenerate().generate, never);
    before.studio.split(sampleScene);
    await before.store.flush();

    const { store, studio } = await open(manualGenerate().generate);
    studio.resume();
    await vi.waitFor(() => expect(store.board.scene.status).toBe("ready"));
  });

  it.each(["{ обірвано", '{"scene":{"status":"невідомо"}}'])("пошкоджений файл відкладає, а не стирає: %s", async (text) => {
    await writeFile(file, text);
    const store = await Store.open(file, characters);
    expect(store.board.scene.status).toBe("empty");
    const names = await readdir(folder);
    expect(names).toEqual([expect.stringMatching(/^board\.broken-.+\.json$/)]);
    expect(await readFile(path.join(folder, names[0]!), "utf8")).toBe(text);
  });

  it("багато змін поспіль: у файлі остання, тимчасових файлів не лишилося", async () => {
    const store = await Store.open(file, characters);
    for (let i = 0; i <= 50; i++) store.update((board) => void (board.scene = { status: "ready", text: "t", title: `${i}` }));
    await store.flush();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(store.board);
    expect(await readdir(folder)).toEqual(["board.json"]);
  });
});

describe("фейкова генерація", () => {
  it("триває 5–20 секунд і падає в кожному п'ятому випадку", async () => {
    const slept: number[] = [];
    const run = (...values: number[]) =>
      createFakeGenerate({ random: () => values.shift()!, sleep: async (ms) => slept.push(ms) })("abc", draft(), characters, new AbortController().signal);
    expect(await run(0, 0.2)).toBe("https://picsum.photos/seed/abc/360/640");
    await expect(run(1, 0.19)).rejects.toThrow();
    expect(slept).toEqual([5_000, 20_000]);
  });
});
