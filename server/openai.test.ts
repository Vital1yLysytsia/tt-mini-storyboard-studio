import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenAi } from "./openai.ts";

const signal = new AbortController().signal;
const ask = () => createOpenAi({ apiKey: "test-key", model: "m" }).ask({ system: "S", user: "U" }, signal);
const reply = (status: number, body: unknown) => {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe("запит до OpenAI", () => {
  it("просить відповідь за схемою і збирає лише текст відповіді", async () => {
    const fetchMock = reply(200, {
      status: "completed",
      output: [
        { type: "reasoning", summary: [] },
        { type: "message", content: [{ type: "output_text", text: '{"a":' }, { type: "output_text", text: "1}" }] },
      ],
    });
    expect(await ask()).toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).not.toContain("test-key");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer test-key" });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: "m",
      store: false,
      instructions: "S",
      input: "U",
      text: { format: { type: "json_schema", strict: true } },
    });
  });

  it.each([
    [401, { error: { code: "invalid_api_key" } }, "badKey"],
    [429, { error: { type: "insufficient_quota", code: "credit_balance_exhausted" } }, "noCredit"],
    [429, { error: { code: "project_spend_limit_exceeded" } }, "noCredit"],
    [429, { error: { type: "rate_limit_error", code: "slow_down" } }, "limit"],
    [503, { error: { code: "server_is_overloaded" } }, "overloaded"],
    [404, { error: { code: "model_not_found" } }, "other"],
    [200, { status: "failed", output: [] }, "overloaded"],
    [200, { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] }, "other"],
  ])("відповідь %s розпізнає правильно", async (status, body, kind) => {
    reply(status, body);
    await expect(ask()).rejects.toMatchObject({ kind });
  });
});
