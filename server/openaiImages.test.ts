import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { characters } from "./characters.ts";
import { createOpenAiGenerate } from "./openaiImages.ts";
import { picturePrompt } from "./picturePrompt.ts";
import { draft } from "./testing.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "images-"));
  for (const method of ["log", "warn"] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(folder, { recursive: true, force: true });
});

/** Відповіді по черзі, остання повторюється. */
const reply = (...answers: [status: number, body: unknown][]) => {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const [status, body] = answers.length > 1 ? answers.shift()! : answers[0]!;
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const picture = { data: [{ b64_json: Buffer.from("картинка").toString("base64") }] };
const generate = () =>
  createOpenAiGenerate({ apiKey: "test-key", model: "m", folder, pauses: [0, 0] })("abc", draft(), characters, new AbortController().signal);

describe("справжня генерація", () => {
  it("зберігає картинку в себе і повертає її адресу", async () => {
    const fetchMock = reply([200, picture]);
    expect(await generate()).toBe("/api/images/abc.jpg");
    expect(await readFile(path.join(folder, "abc.jpg"), "utf8")).toBe("картинка");
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body).toMatchObject({ model: "m", size: "720x1280", quality: "low" });
    expect(body.prompt).toContain("Maya waits at a corner table");
  });

  it("тимчасовий збій повторює, а відмову ні: вона коштувала б ще спроби без користі", async () => {
    const flaky = reply([429, { error: { code: "rate_limit_exceeded" } }], [200, picture]);
    await generate();
    expect(flaky).toHaveBeenCalledTimes(2);

    const blocked = reply([400, { error: { type: "image_generation_user_error", code: "moderation_blocked" } }]);
    await expect(generate()).rejects.toMatchObject({ kind: "blocked" });
    expect(blocked).toHaveBeenCalledTimes(1);
    expect(await readdir(folder)).toEqual(["abc.jpg"]);
  });
});

describe("опис для картинки", () => {
  it("бере одяг саме цього шота, а звичайний лише коли іншого немає", () => {
    const prompt = picturePrompt(
      draft({ characters: ["maya", "claire"], outfits: [{ character: "claire", outfit: "white shirt, no jacket" }], extras: ["waiter"] }),
      characters,
    );
    expect(prompt).toContain("Maya: 28, long dark wavy hair, brown eyes. Wears: red silk slip dress.");
    expect(prompt).toContain("Wears: white shirt, no jacket.");
    expect(prompt).not.toContain("grey suit");
    expect(prompt).toContain("Also in frame: waiter");
  });

  it("каже, хто говорить, але не дає самих слів", () => {
    const prompt = picturePrompt(draft({ line: { speaker: "maya", text: "Then tell me." } }), characters);
    expect(prompt).toContain("Maya is speaking.");
    expect(prompt).not.toContain("Then tell me");
  });
});
