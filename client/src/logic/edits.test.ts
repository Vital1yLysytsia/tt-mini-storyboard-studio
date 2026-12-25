import { describe, expect, it } from "vitest";
import { checkEdits, lineHint } from "./edits.ts";

const shot = { action: "Claire speaks", duration: 4, line: { speaker: "claire", text: "one two three" } };
const check = (draft: Parameters<typeof checkEdits>[1]) => checkEdits(shot, draft, () => "Claire");
const say = (words: number) => ({ speaker: "claire", text: "word ".repeat(words) });

describe("правки шота", () => {
  it("надсилає лише змінене", () => {
    expect(check({ action: " Claire stands " })).toEqual({ edit: { action: "Claire stands" }, problems: {} });
    expect(check({})).toEqual({ edit: {}, problems: {} });
  });

  it("порожню дію не надсилає", () => {
    const { edit, problems } = check({ action: "  " });
    expect(edit).toEqual({});
    expect(problems.action).toBeTruthy();
  });

  it("порожня репліка означає, що її немає", () => {
    expect(check({ line: { speaker: "claire", text: " " } }).edit).toEqual({ line: null });
  });

  it("задовгу репліку не надсилає, а решту зберігає", () => {
    const { edit, problems } = check({ action: "Claire stands", line: say(11) });
    expect(edit).toEqual({ action: "Claire stands" });
    expect(problems.line).toMatch(/^Задовго: 11 слів, а за 4 секунди Claire встигне 10\./);
  });

  it("перевіряє репліку разом із новою тривалістю", () => {
    expect(check({ line: say(11), duration: 5 }).problems).toEqual({});
    expect(checkEdits({ ...shot, line: say(10) }, { duration: 3 }, () => "Claire").edit).toEqual({});
  });
});

describe("підказка під реплікою", () => {
  it("рахує слова й радить, що робити", () => {
    expect(lineHint("a b c", 5, "Claire")).toBe("3 слова із 12 можливих за 5 секунд");
    expect(lineHint("a ".repeat(16), 6, "Claire")).toBe(
      "Задовго: 16 слів, а за 6 секунд Claire встигне 15. Скороти репліку.",
    );
    expect(lineHint("", 5, "Claire")).toMatch(/^Можна лишити порожнім/);
  });
});
