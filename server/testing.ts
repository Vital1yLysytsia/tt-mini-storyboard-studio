// Спільне для тестів: сцена із завдання, правильна відповідь AI та підробки.
import type { ShotDraft, Storyboard } from "../shared/types.ts";
import type { Ai, Prompt } from "./ai.ts";
import type { Generate } from "./generation.ts";

export const sampleScene = `INT. ROOFTOP RESTAURANT — EVENING

MAYA (28, red silk dress) waits at a corner table, city lights behind her.
She checks her phone. No messages.

CLAIRE (30, grey suit) arrives, out of breath, and sits without asking.

CLAIRE: You weren't supposed to find out like this. I wanted to tell you
myself, before the board meeting, before anyone from the family could twist
it into something it isn't, because I know how it looks and I know what
you think of me right now.

MAYA: Then tell me. Now.

A WAITER sets down two glasses of wine. Neither of them touches it.

Claire slides a folded document across the table. Maya reads it. Her hand
shakes.

LATER. The restaurant is empty, it is dark outside. Maya, now wrapped in
Claire's grey jacket, stands at the railing. Claire joins her.

CLAIRE: I'm not leaving you alone with this.

Maya doesn't answer. She takes Claire's hand.`;

export const draft = (over: Partial<ShotDraft> = {}): ShotDraft => ({
  n: 1,
  duration: 4,
  characters: ["maya"],
  action: "Maya waits at a corner table",
  line: null,
  setting: "Rooftop restaurant, evening, warm light",
  framing: "wide",
  outfits: [],
  extras: [],
  ...over,
});

const says = (speaker: string, text: string, duration = 6) => draft({ characters: [speaker], line: { speaker, text }, duration });
const jacket = [{ character: "maya", outfit: "red silk slip dress, Claire's grey jacket over it" }];

/** Дев'ять шотів, усе за правилами. */
export const goodStoryboard = (): Storyboard => ({
  title: "Rooftop",
  shots: [
    draft(),
    says("claire", "You weren't supposed to find out like this."),
    says("claire", "I wanted to tell you myself, before the board meeting,"),
    says("claire", "before anyone from the family could twist it into something it isn't,"),
    says("claire", "because I know how it looks and I know what you think of me"),
    says("claire", "right now.", 2),
    says("maya", "Then tell me. Now.", 2),
    draft({ characters: ["maya", "claire"], action: "A waiter sets down two glasses of wine", extras: ["waiter"] }),
    { ...says("claire", "I'm not leaving you alone with this."), characters: ["maya", "claire"], outfits: jacket },
  ].map((shot, i) => ({ ...shot, n: i + 1 })),
});

/** AI, який відповідає заготовленим по черзі. Помилка в списку означає збій зв'язку. */
export function fakeAi(...answers: (unknown | Error)[]): Ai & { prompts: Prompt[] } {
  const prompts: Prompt[] = [];
  return {
    prompts,
    async ask(prompt) {
      const answer = answers[prompts.length];
      prompts.push(prompt);
      if (answer instanceof Error) throw answer;
      return typeof answer === "string" ? answer : JSON.stringify(answer);
    },
  };
}

/** Генерація, яку тест завершує сам. */
export function manualGenerate() {
  const started: string[] = [];
  const active = new Map<string, { resolve: (url: string) => void; reject: (error: Error) => void }>();
  let peak = 0;
  const generate: Generate = (takeId, _shot, _characters, signal) =>
    new Promise((resolve, reject) => {
      started.push(takeId);
      active.set(takeId, { resolve, reject });
      peak = Math.max(peak, active.size);
      signal.addEventListener("abort", () => {
        active.delete(takeId);
        reject(new Error("зупинено"));
      });
    });
  const finish = async (takeId: string, ok = true, url = `https://picsum.photos/seed/${takeId}/360/640`) => {
    const job = active.get(takeId);
    if (!job) throw new Error(`Дубль ${takeId} зараз не генерується`);
    active.delete(takeId);
    if (ok) job.resolve(url);
    else job.reject(new Error("невдача"));
    await tick();
  };
  return { generate, started, active, finish, peak: () => peak };
}

/** Дає виконатися всьому, що вже чекає на проміси. */
export const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
