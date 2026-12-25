import { afterEach, describe, expect, it, vi } from "vitest";
import { answerSchema } from "./aiRequest.ts";
import { createGemini } from "./gemini.ts";

const signal = new AbortController().signal;
const ask = (apiKey: string | null = "test-key") => createGemini({ apiKey, model: "m" }).ask({ system: "S", user: "U" }, signal);
const reply = (status: number, body: unknown) => {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe("запит до Gemini", () => {
  it("ключ іде в заголовку, а не в адресі; текст збирається лише з відповіді моделі", async () => {
    const fetchMock = reply(200, {
      status: "completed",
      steps: [
        { type: "thought", content: [{ type: "text", text: "hmm" }] },
        { type: "model_output", content: [{ type: "text", text: '{"a":' }, { type: "text", text: "1}" }] },
      ],
    });
    expect(await ask()).toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).not.toContain("test-key");
    expect(init?.headers).toMatchObject({ "x-goog-api-key": "test-key" });
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: "m", store: false, system_instruction: "S", input: "U" });
  });

  it("схема містить лише те, що є в переліку Gemini", () => {
    const allowed = ["type", "description", "properties", "required", "additionalProperties", "items", "minItems", "minimum", "maximum", "anyOf"];
    const visit = (schema: Record<string, unknown>) => {
      expect(allowed).toEqual(expect.arrayContaining(Object.keys(schema)));
      const children = [...Object.values(schema.properties ?? {}), ...((schema.anyOf as unknown[]) ?? []), schema.items];
      for (const child of children) if (child) visit(child as Record<string, unknown>);
    };
    visit(answerSchema() as Record<string, unknown>);
  });

  it.each([
    [400, [{ error: { code: 400, details: [{ reason: "API_KEY_INVALID" }] } }], "badKey"],
    [401, { error: { code: "authentication" } }, "badKey"],
    [429, { error: { code: "quota_exceeded" } }, "limit"],
    [503, { error: { code: "service_unavailable" } }, "overloaded"],
    [404, { error: { code: "model_not_found" } }, "other"],
    [200, { status: "failed" }, "overloaded"],
    [200, "щось інше", "other"],
  ])("відповідь %s розпізнає правильно", async (status, body, kind) => {
    reply(status, body);
    await expect(ask()).rejects.toMatchObject({ kind });
  });

  it("без ключа або з кирилицею в ключі нікуди не звертається", async () => {
    const fetchMock = reply(200, {});
    await expect(ask(null)).rejects.toMatchObject({ kind: "noKey" });
    await expect(ask("мій-ключ")).rejects.toMatchObject({ kind: "badKey" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("відрізняє зникнення зв'язку від надто довгого очікування і не показує ключ", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("fetch failed")));
    await expect(ask()).rejects.toMatchObject({ kind: "network" });
    vi.stubGlobal("fetch", async () => Promise.reject(new DOMException("late", "TimeoutError")));
    await expect(ask()).rejects.toMatchObject({ kind: "timeout" });
    reply(400, { error: "bad test-key" });
    await expect(ask()).rejects.toSatisfy((error: Error) => !error.message.includes("test-key"));
  });
});
