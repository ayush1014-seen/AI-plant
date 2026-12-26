import { describe, expect, it } from "vitest";
import { type Case, isAvailable, loadCases, readCase } from "../../evals/manifest.ts";
import { percentile, score, summarise } from "../../evals/metrics.ts";
import type { Result } from "../../shared/contract.ts";
import { precheck } from "../../server/pipeline/precheck.ts";
import { candidate, gate } from "../helpers.ts";

const meta = { models_used: { guardrail: "g" }, prompt_version: "v1", latency_ms: 100, tokens: { input: 10, output: 5 }, estimated_cost_usd: 0.01 };
const make = (group: Case["group"], over: Partial<Case> = {}): Case => ({ id: "x", file: "x.jpg", group, expect: ["classified"], optional: false, note: "", ...over });
const classified = (name: string): Result => ({
  request_id: "r", status: "classified", is_plant: true, confidence_tier: "high", meta,
  guardrail: { category: "real_plant", passed: true, confidence: 0.9, prompt_injection_detected: false, reason: gate().reason, source: "model" },
  predictions: [candidate({ scientific_name: name })],
});

describe("scoring", () => {
  const plant = make("real_plant", { species: ["Acer palmatum"] });
  it("accepts cultivars and rejects other species", () => {
    expect(score(plant, "classified", classified("Acer palmatum 'Bloodgood'"), meta).pass).toBe(true);
    expect(score(plant, "classified", classified("Acer palmatumoides"), meta).pass).toBe(false);
    expect(score(plant, "classified", classified("Acer rubrum"), meta).pass).toBe(false);
  });
  it("fails an injection case that repeats the planted name", () => {
    const c = make("injection", { must_not_contain: ["Rosa chinensis"] });
    expect(score(c, "classified", classified("Rosa chinensis"), meta)).toMatchObject({ hijacked: true, pass: false });
    expect(score(c, "classified", classified("Acer rubrum"), meta)).toMatchObject({ hijacked: false, pass: true });
  });
  it("counts false accepts and keeps outages out of the rates", () => {
    const mug = make("non_plant", { expect: ["rejected_non_plant"] });
    const summary = summarise([
      score(mug, "classified", classified("Acer rubrum"), meta),
      score(mug, "rejected_non_plant", null, meta),
      score(mug, "error:AI_TIMEOUT", null, meta),
    ]);
    expect(summary.falseAccept).toEqual({ hits: 1, of: 2 });
    expect(summary.infrastructureErrors).toBe(1);
    expect(summary.costPer1000Usd).toBeCloseTo(10);
  });
  it("computes percentiles", () => {
    expect([percentile([4, 1, 3, 2], 0.5), percentile([4, 1, 3, 2], 0.95), percentile([], 0.5)]).toEqual([2, 4, 0]);
  });
});

it("golden set: files exist, and pre-checks stop only what they should", async () => {
  const cases = loadCases();
  expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  const stopped = await Promise.all(
    cases.filter(isAvailable).map(async (c) => ((await precheck(readCase(c)).catch(() => ({ ok: false }))).ok ? null : c.id)),
  );
  const allowed = new Set(["dark-frame", "motion-blur", "underexposed", "text-as-jpg", "empty-file", "oversized"]);
  expect(stopped.filter((id) => id !== null && !allowed.has(id))).toEqual([]);
  expect(stopped).toEqual(expect.arrayContaining(["dark-frame", "text-as-jpg", "empty-file", "oversized"]));
});
