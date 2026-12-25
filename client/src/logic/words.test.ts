import { describe, expect, it } from "vitest";
import { formatNumber, joinList, shotsCount } from "./words.ts";

describe("слова й числа", () => {
  it("узгоджує «шот» з будь-яким числом", () => {
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map(shotsCount)).toEqual([
      "1 шот",
      "2 шоти",
      "5 шотів",
      "11 шотів",
      "12 шотів",
      "21 шот",
      "22 шоти",
      "25 шотів",
      "111 шотів",
    ]);
  });

  it("пише дроби з комою", () => {
    expect(formatNumber(3.5)).toBe("3,5");
    expect(formatNumber(4)).toBe("4");
  });

  it("перелічує через кому та «і»", () => {
    expect(joinList([4])).toBe("4");
    expect(joinList([4, 5])).toBe("4 і 5");
    expect(joinList([4, 5, 9])).toBe("4, 5 і 9");
  });
});
