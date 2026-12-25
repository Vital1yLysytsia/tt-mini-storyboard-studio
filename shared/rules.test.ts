import { describe, expect, it } from "vitest";
import { countWords, lineFits, maxWords } from "./rules.ts";

describe("репліка вміщується в шот", () => {
  it("рахує слова, а не пробіли", () => {
    expect(countWords("  Then tell me.\n Now. ")).toBe(4);
    expect(countWords("   ")).toBe(0);
  });

  it("дозволяє рівно тривалість × 2,5 і не більше", () => {
    expect(maxWords(5)).toBe(12);
    expect(lineFits("a ".repeat(15), 6)).toBe(true);
    expect(lineFits("a ".repeat(16), 6)).toBe(false);
  });
});
