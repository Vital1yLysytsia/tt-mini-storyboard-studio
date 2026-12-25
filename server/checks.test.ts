import { describe, expect, it } from "vitest";
import { characters } from "./characters.ts";
import { checkAnswer } from "./checks.ts";
import { draft, goodStoryboard, sampleScene } from "./testing.ts";

const check = (storyboard: unknown, scene = sampleScene) => checkAnswer(JSON.stringify(storyboard), scene, characters);
const issuesOf = (storyboard: unknown, scene?: string) => {
  const result = check(storyboard, scene);
  return result.ok ? [] : result.issues;
};
/** Правильна відповідь, у якій зіпсовано один шот. */
const broken = (n: number, over: object) => {
  const storyboard = goodStoryboard();
  storyboard.shots = storyboard.shots.map((shot) => (shot.n === n ? { ...shot, ...over } : shot));
  return storyboard;
};
const noDialogue = "INT. ROOM\n\nMaya waits.";

describe("перевірка відповіді AI", () => {
  it("приймає правильну відповідь і сама нумерує шоти", () => {
    const storyboard = goodStoryboard();
    storyboard.shots.forEach((shot) => (shot.n = 7));
    const result = check(storyboard);
    expect(result.ok && result.storyboard.shots.map((shot) => shot.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it.each(["", "Here are the shots", '{"title":"A","shots":[{"n":1'])("не приймає не список: %s", (answer) => {
    expect(checkAnswer(answer, sampleScene, characters).ok).toBe(false);
  });

  it("каже, в якому шоті бракує поля", () => {
    const [issue] = issuesOf(broken(3, { setting: undefined }));
    expect(issue).toMatchObject({ shot: 3, message: "AI описав цей шот не повністю." });
    expect(issue?.fix).toContain("setting");
  });

  it.each([1, 7, 1.9])("не приймає тривалість %s", (duration) => {
    expect(issuesOf({ title: "A", shots: [draft({ duration })] }, noDialogue)).toHaveLength(1);
  });

  it("знаходить персонажів поза списком усюди, де їх можна вказати", () => {
    const shot = draft({ characters: ["waiter"], outfits: [{ character: "cook", outfit: "apron" }], line: { speaker: "guest", text: "Hi" } });
    const text = issuesOf({ title: "A", shots: [shot] }, noDialogue).map((issue) => issue.message).join();
    for (const id of ["waiter", "cook", "guest"]) expect(text).toContain(`«${id}»`);
  });

  it("пояснює, на скільки репліка задовга", () => {
    const text = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen";
    expect(issuesOf({ title: "A", shots: [draft({ duration: 6, line: { speaker: "maya", text } })] }, noDialogue)).toMatchObject([
      { shot: 1, quote: text, message: "Репліка задовга: 16 слів, а за 6 секунд встигнуть сказати 15." },
    ]);
  });

  it("повертає всі помилки разом, а не по одній", () => {
    const storyboard = broken(1, { duration: 9 });
    storyboard.shots[7]!.characters = ["waiter"];
    storyboard.shots[8]!.line = null;
    expect(issuesOf(storyboard)).toHaveLength(3);
  });
});

describe("діалог зі сцени", () => {
  it("не зважає на регістр, лапки, розділові знаки й ремарки", () => {
    expect(issuesOf(broken(7, { line: { speaker: "maya", text: "“then tell me — NOW!”" } }))).toEqual([]);
    expect(issuesOf(broken(2, { line: { speaker: "claire", text: "You weren’t supposed to find out like this…" } }))).toEqual([]);
    expect(issuesOf(goodStoryboard(), sampleScene.replace("MAYA: Then", "MAYA (V.O.): (quietly) Then"))).toEqual([]);
  });

  it("помічає скорочену репліку й показує, звідки вона розійшлася", () => {
    expect(issuesOf(broken(4, { line: { speaker: "claire", text: "before the family could twist it," } }))).toMatchObject([
      { shot: 4, message: "AI загубив або змінив слова в репліці Claire.", quote: expect.stringMatching(/^anyone from the family/) },
    ]);
  });

  it("помічає загублену, чужу, переставлену й вигадану репліку", () => {
    expect(issuesOf(broken(7, { line: null }))).toHaveLength(1);
    expect(issuesOf(broken(7, { line: { speaker: "claire", text: "Then tell me. Now." } }))).toHaveLength(1);
    expect(issuesOf(broken(1, { line: { speaker: "maya", text: "Where is she?" } })).length).toBeGreaterThan(0);
    const extra = goodStoryboard();
    extra.shots.push(draft({ line: { speaker: "maya", text: "Thank you." } }));
    expect(issuesOf(extra)).toMatchObject([{ shot: 10, message: "AI додав репліку, якої немає у сцені." }]);
    const swapped = goodStoryboard();
    [swapped.shots[1], swapped.shots[2]] = [swapped.shots[2]!, swapped.shots[1]!];
    expect(issuesOf(swapped).length).toBeGreaterThan(0);
  });

  it("знаходить дві незалежні помилки за один раз", () => {
    const storyboard = broken(3, { line: null });
    storyboard.shots[8]!.line!.text = "I'm not leaving you.";
    expect(issuesOf(storyboard)).toHaveLength(2);
  });

  it("працює, коли порожні рядки загубилися під час копіювання з PDF", () => {
    const pasted = sampleScene.replace(/\n\n/g, "\n");
    expect(issuesOf(goodStoryboard(), pasted)).toEqual([]);
    expect(issuesOf(broken(7, { line: null }), pasted)).toHaveLength(1);
  });

  it("розуміє переноси рядків Windows", () => {
    expect(issuesOf(goodStoryboard(), sampleScene.replace(/\n/g, "\r\n"))).toEqual([]);
  });

  it("не вимагає репліки того, кого немає у списку", () => {
    const scene = sampleScene.replace("A WAITER sets", "WAITER: Your wine.\n\nA WAITER sets");
    expect(issuesOf(goodStoryboard(), scene)).toEqual([]);
  });
});
