import { describe, expect, it } from "vitest";
import { loadConfig } from "../../server/config.ts";
import { GateOutputSchema } from "../../server/pipeline/schemas.ts";
import { createProvider } from "../../server/providers/index.ts";
import { OpenAICompatibleProvider } from "../../server/providers/openai-compatible.ts";
import type { VisionProvider } from "../../server/providers/types.ts";
import { gate } from "../helpers.ts";

type Reply = { status: number; body?: unknown } | "hang";
const FAST_RETRY = { "content-type": "application/json", "retry-after-ms": "1", "retry-after": "0" };

function fakeFetch(...replies: Reply[]) {
  const sent: Array<{ url: string; body: any }> = [];
  const impl = (async (url: any, init: any) => {
    sent.push({ url: String(url?.url ?? url), body: JSON.parse(init.body) });
    const reply = replies[Math.min(sent.length, replies.length) - 1]!;
    if (reply === "hang") {
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    }
    return new Response(JSON.stringify(reply.body ?? { error: { message: "x" } }), { status: reply.status, headers: FAST_RETRY });
  }) as typeof fetch;
  return { impl, sent };
}

const request = (model = "gemini-3.1-flash-lite", signal = AbortSignal.timeout(5000)) => ({
  model,
  system: "system prompt",
  user: "check",
  image: { data: Buffer.from("img"), mediaType: "image/jpeg" as const },
  schema: GateOutputSchema,
  schemaName: "plant_gate",
  maxOutputTokens: 100,
  signal,
});

const openaiOk = (finish_reason = "stop", refusal: string | null = null) => ({
  status: 200,
  body: {
    id: "c", object: "chat.completion", model: "m",
    choices: [{ index: 0, finish_reason, message: { role: "assistant", content: JSON.stringify(gate()), refusal } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  },
});

const makeProvider = (f: typeof fetch, timeoutMs = 2000): VisionProvider =>
  new OpenAICompatibleProvider({ baseUrl: "http://localhost:11434/v1", timeoutMs, maxRetries: 2, fetch: f });

describe("openai_compatible / gemini adapter", () => {
  it("returns the same neutral reply", async () => {
    const { impl } = fakeFetch(openaiOk());
    const reply = await makeProvider(impl).generate(request());
    expect(reply).toMatchObject({ outcome: "complete", usage: { input: 10, output: 5 } });
    expect(GateOutputSchema.parse(JSON.parse(reply.text))).toEqual(gate());
  });
  it.each([429, 500, 503])("recovers from a transient %i", async (status) => {
    const { impl, sent } = fakeFetch({ status }, openaiOk());
    expect((await makeProvider(impl).generate(request())).outcome).toBe("complete");
    expect(sent).toHaveLength(2);
  });
  it("gives up after the retry limit", async () => {
    const { impl, sent } = fakeFetch({ status: 503 });
    await expect(makeProvider(impl).generate(request())).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
    expect(sent).toHaveLength(3);
  });
  it.each([400, 401, 404])("does not retry a %i", async (status) => {
    const { impl, sent } = fakeFetch({ status });
    await expect(makeProvider(impl).generate(request())).rejects.toMatchObject({ code: "AI_NOT_CONFIGURED" });
    expect(sent).toHaveLength(1);
  });
  it("stops at the request deadline", async () => {
    const { impl } = fakeFetch("hang");
    await expect(makeProvider(impl).generate(request(undefined, AbortSignal.timeout(50)))).rejects.toMatchObject({ code: "AI_TIMEOUT" });
  });
});

it("openai_compatible reports refusals", async () => {
  const { impl } = fakeFetch(openaiOk("stop", "no"));
  expect((await makeProvider(impl).generate(request())).outcome).toBe("refused");
});

it("openai_compatible reports actual served model and cached tokens", async () => {
  const { impl } = fakeFetch({
    status: 200,
    body: {
      id: "c", object: "chat.completion", model: "gemini-3.5-flash-lite-001",
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(gate()), refusal: null } }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, prompt_tokens_details: { cached_tokens: 40 } },
    },
  });
  const reply = await makeProvider(impl).generate(request("gemini-3.5-flash-lite"));
  expect(reply.model).toBe("gemini-3.5-flash-lite-001");
  expect(reply.usage).toEqual({ input: 60, output: 20, cacheRead: 40 });
});

it("openai_compatible fails fast without an API key for remote endpoints", async () => {
  const provider = new OpenAICompatibleProvider({
    name: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    timeoutMs: 2000,
    maxRetries: 1,
  });
  await expect(provider.generate(request("gemini-3.5-flash-lite"))).rejects.toMatchObject({ code: "AI_NOT_CONFIGURED" });
});

it("selects the provider from the environment", () => {
  expect(createProvider(loadConfig({ GEMINI_API_KEY: "test" })).name).toBe("gemini");
  expect(createProvider(loadConfig({ AI_PROVIDER: "openai_compatible" })).name).toBe("openai_compatible");
  expect(() => loadConfig({ AI_PROVIDER: "plantnet" })).toThrow(/AI_PROVIDER/);
  expect(() => loadConfig({ SPECIES_MIN_CONFIDENCE: "0.9", SPECIES_HIGH_CONFIDENCE: "0.7" })).toThrow(/SPECIES_HIGH_CONFIDENCE/);
});
