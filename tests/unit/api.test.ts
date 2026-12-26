import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { ErrorResponseSchema, ResultSchema } from "../../shared/contract.ts";
import { buildApp } from "../../server/app.ts";
import { AppError } from "../../server/errors.ts";
import { loadPrompts } from "../../server/prompts/index.ts";
import { FakeProvider, flat, gate, goodJpeg, species, testConfig } from "../helpers.ts";

let app: FastifyInstance;
afterEach(() => app?.close());

async function start(provider: FakeProvider, env: Record<string, string> = {}, logger: boolean | object = false) {
  app = await buildApp({ config: testConfig(env), provider, prompts: loadPrompts("v1") }, logger);
}

function send(image: Buffer, field = "image") {
  const form = new FormData();
  form.append(field, new Blob([new Uint8Array(image)], { type: "image/jpeg" }), "photo.jpg");
  const request = new Request("http://x", { method: "POST", body: form });
  return request.arrayBuffer().then((body) =>
    app.inject({
      method: "POST",
      url: "/api/v1/classify",
      headers: { "content-type": request.headers.get("content-type")! },
      payload: Buffer.from(body),
    }),
  );
}

describe("outcomes", () => {
  it("classifies with two calls and adds up tokens and cost", async () => {
    const provider = new FakeProvider(gate(), species());
    await start(provider, { AI_PROVIDER: "gemini" });
    const res = await send(await goodJpeg());
    expect(res.statusCode).toBe(200);
    const body = ResultSchema.parse(res.json());
    expect(body.status).toBe("classified");
    expect(body.meta).toMatchObject({
      models_used: { guardrail: "gemini-3.1-flash-lite", classifier: "gemini-3.5-flash-lite" },
      tokens: { input: 2000, output: 200 },
      estimated_cost_usd: 0.00095,
    });
    expect(provider.requests.map((r) => r.model)).toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
  });

  it("uses Gemini models and pricing by default", async () => {
    const provider = new FakeProvider(gate(), species());
    await start(provider);
    const res = await send(await goodJpeg());
    expect(res.statusCode).toBe(200);
    const body = ResultSchema.parse(res.json());
    expect(body.meta).toMatchObject({
      models_used: { guardrail: "gemini-3.1-flash-lite", classifier: "gemini-3.5-flash-lite" },
      tokens: { input: 2000, output: 200 },
      estimated_cost_usd: 0.00095,
    });
    expect(provider.requests.map((r) => r.model)).toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
  });

  it("stops after the gate for a non-plant", async () => {
    const provider = new FakeProvider(gate({ category: "non_plant", is_plant: false }));
    await start(provider);
    const body = (await send(await goodJpeg())).json();
    expect(body).toMatchObject({ status: "rejected_non_plant", predictions: [], meta: { models_used: { guardrail: "gemini-3.1-flash-lite" } } });
    expect(body.meta.models_used.classifier).toBeUndefined();
    expect(provider.requests).toHaveLength(1);
  });

  it("makes no AI call for a dark frame", async () => {
    const provider = new FakeProvider();
    await start(provider);
    const body = (await send(await flat(2).jpeg().toBuffer())).json();
    expect(body).toMatchObject({ status: "low_confidence", is_plant: null, guardrail: { source: "precheck" }, meta: { estimated_cost_usd: 0 } });
    expect(provider.requests).toHaveLength(0);
  });
});

describe("bad AI replies", () => {
  it.each([
    ["malformed JSON", { raw: { text: "Sure! It is a rose" } }],
    ["unexpected enum", { ...gate(), category: "definitely_a_plant" }],
    ["out-of-range confidence", { ...gate(), confidence: 95 }],
    ["cut-off reply", { raw: { text: '{"cat', outcome: "incomplete" } }],
  ])("repairs %s once", async (_name, bad) => {
    const provider = new FakeProvider(bad, gate({ category: "non_plant", is_plant: false }));
    await start(provider);
    expect((await send(await goodJpeg())).json().status).toBe("rejected_non_plant");
    expect(provider.requests[1]!.user).toContain("previous answer was rejected");
  });

  it("accepts JSON inside a code fence", async () => {
    await start(new FakeProvider({ raw: { text: "```json\n" + JSON.stringify(gate({ category: "non_plant", is_plant: false })) + "\n```" } }));
    expect((await send(await goodJpeg())).statusCode).toBe(200);
  });

  it("fails safely after two bad replies", async () => {
    await start(new FakeProvider({ raw: { text: "nope" } }, { raw: { text: "nope" } }));
    const res = await send(await goodJpeg());
    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain("nope");
    expect(ErrorResponseSchema.parse(res.json()).error.code).toBe("AI_INVALID_OUTPUT");
  });

  it("does not retry a refusal", async () => {
    const provider = new FakeProvider({ raw: { text: "I can't help with that", outcome: "refused" } });
    await start(provider);
    expect((await send(await goodJpeg())).json().error.code).toBe("AI_REFUSED");
    expect(provider.requests).toHaveLength(1);
  });
});

describe("errors and limits", () => {
  it("hides internal error details", async () => {
    await start(new FakeProvider(new AppError("AI_UNAVAILABLE", "secret upstream detail")));
    const res = await send(await goodJpeg());
    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain("secret");
  });
  it.each([
    ["empty", Buffer.alloc(0), 400, "EMPTY_FILE"],
    ["text", Buffer.from("hello there"), 415, "UNSUPPORTED_TYPE"],
    ["oversized", Buffer.alloc(11 * 1024 * 1024, 1), 413, "FILE_TOO_LARGE"],
  ])("rejects an %s file", async (_name, file, status, code) => {
    await start(new FakeProvider());
    const res = await send(file);
    expect([res.statusCode, res.json().error.code]).toEqual([status, code]);
  });
  it("requires the image field", async () => {
    await start(new FakeProvider());
    expect((await send(await goodJpeg(), "other")).json().error.code).toBe("NO_FILE");
    expect((await app.inject({ method: "POST", url: "/api/v1/classify" })).json().error.code).toBe("NO_FILE");
  });
  it("rate-limits by client", async () => {
    await start(new FakeProvider(), { RATE_LIMIT_MAX: "2" });
    const dark = await flat(2).jpeg().toBuffer();
    expect((await send(dark)).statusCode).toBe(200);
    expect((await send(dark)).statusCode).toBe(200);
    const limited = await send(dark);
    expect([limited.statusCode, limited.json().error.code]).toEqual([429, "RATE_LIMITED"]);
  });
  it("answers /health without calling the AI", async () => {
    const provider = new FakeProvider();
    await start(provider);
    expect((await app.inject("/health")).json().status).toBe("ok");
    expect(provider.requests).toHaveLength(0);
  });
  it("allows harmless extra multipart fields alongside image", async () => {
    const provider = new FakeProvider(gate({ category: "non_plant", is_plant: false }));
    await start(provider);
    const form = new FormData();
    form.append("note", "balcony test");
    form.append("image", new Blob([new Uint8Array(await goodJpeg())], { type: "image/jpeg" }), "photo.jpg");
    const request = new Request("http://x", { method: "POST", body: form });
    const body = Buffer.from(await request.arrayBuffer());
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/classify",
      headers: { "content-type": request.headers.get("content-type")! },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("rejected_non_plant");
  });
});

it("logs telemetry for success and failure without image data", async () => {
  const lines: string[] = [];
  await start(new FakeProvider(gate({ category: "non_plant", is_plant: false }), new AppError("AI_TIMEOUT")), {}, {
    level: "info",
    stream: { write: (line: string) => void lines.push(line) },
  });
  const image = await goodJpeg();
  await send(image);
  await send(image);
  const events = lines.map((l) => JSON.parse(l)).filter((l) => l.event === "classify");
  expect(events.map((e) => e.outcome)).toEqual(["rejected_non_plant", "error:AI_TIMEOUT"]);
  for (const e of events) {
    expect(e).toMatchObject({ prompt_version: "v1", models_used: { guardrail: "gemini-3.1-flash-lite" } });
    for (const key of ["request_id", "latency_ms", "tokens", "estimated_cost_usd"]) expect(e).toHaveProperty(key);
  }
  expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(5000);
});
