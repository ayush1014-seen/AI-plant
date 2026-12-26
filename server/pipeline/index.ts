import { type Guardrail, type Meta, type Result, ResultSchema } from "../../shared/contract.ts";
import type { Config } from "../config.ts";
import { Meter } from "../pricing.ts";
import type { Prompts } from "../prompts/index.ts";
import type { VisionProvider } from "../providers/types.ts";
import { decideGate, decidePrecheck, decideSpecies, type StopDecision, type Thresholds } from "./policy.ts";
import { precheck } from "./precheck.ts";
import { GateOutputSchema, SpeciesOutputSchema } from "./schemas.ts";
import { generateStructured } from "./structured.ts";

export interface PipelineDeps {
  config: Config;
  provider: VisionProvider;
  prompts: Prompts;
}

/** Filled in as the request runs, so telemetry is complete even when a later stage throws. */
export class Trace {
  readonly requestId: string;
  readonly models: Meta["models_used"] = {};
  readonly meter: Meter;
  readonly promptVersion: string;
  private readonly started = performance.now();

  constructor(requestId: string, promptVersion: string, pricesJson?: string) {
    this.requestId = requestId;
    this.promptVersion = promptVersion;
    this.meter = new Meter(pricesJson);
  }

  meta(): Meta {
    return {
      models_used: { ...this.models },
      prompt_version: this.promptVersion,
      latency_ms: Math.round(performance.now() - this.started),
      tokens: { ...this.meter.tokens },
      estimated_cost_usd: this.meter.costUsd,
    };
  }
}

export const newTrace = (requestId: string, { config, prompts }: Pick<PipelineDeps, "config" | "prompts">) =>
  new Trace(requestId, prompts.version, config.MODEL_PRICES_JSON);

export const thresholds = (config: Config): Thresholds => ({
  guardrailMin: config.GUARDRAIL_MIN_CONFIDENCE,
  speciesMin: config.SPECIES_MIN_CONFIDENCE,
  speciesMargin: config.SPECIES_MIN_MARGIN,
  speciesHigh: config.SPECIES_HIGH_CONFIDENCE,
});

export async function classifyImage(file: Buffer, deps: PipelineDeps, trace: Trace): Promise<Result> {
  const { config, provider, prompts } = deps;
  const limits = thresholds(config);
  const signal = AbortSignal.timeout(config.REQUEST_DEADLINE_MS);

  const checked = await precheck(file);
  if (!checked.ok) return stopped(decidePrecheck(checked.issue), trace);

  trace.models.guardrail = config.GUARDRAIL_MODEL;
  const gate = await generateStructured(
    provider,
    {
      model: config.GUARDRAIL_MODEL,
      system: prompts.gatekeeper,
      user: "Check this photo.",
      image: { data: checked.gateImage, mediaType: "image/jpeg" },
      schema: GateOutputSchema,
      schemaName: "plant_gate",
      maxOutputTokens: 4000,
      signal,
    },
    trace.meter,
  );
  trace.models.guardrail = gate.model;
  const decision = decideGate(gate.data, limits);
  if (decision.next === "stop") return stopped(decision, trace);

  trace.models.classifier = config.CLASSIFIER_MODEL;
  const species = await generateStructured(
    provider,
    {
      model: config.CLASSIFIER_MODEL,
      system: prompts.classifier,
      user: "Identify the plant in this photo.",
      image: { data: checked.classifyImage, mediaType: "image/jpeg" },
      schema: SpeciesOutputSchema,
      schemaName: "plant_species",
      maxOutputTokens: 10_000,
      signal,
    },
    trace.meter,
  );
  trace.models.classifier = species.model;
  return finish(decideSpecies(species.data, gate.data, limits), decision.guardrail, trace);
}

export function stopped(decision: StopDecision, trace: Trace): Result {
  const { next: _, ...outcome } = decision;
  return ResultSchema.parse({ request_id: trace.requestId, ...outcome, predictions: [], meta: trace.meta() });
}

export function finish(decision: ReturnType<typeof decideSpecies>, guardrail: Guardrail, trace: Trace): Result {
  const base = { request_id: trace.requestId, guardrail, meta: trace.meta() };
  return ResultSchema.parse(
    decision.status === "classified"
      ? { ...base, status: "classified", is_plant: true, confidence_tier: decision.tier, predictions: decision.predictions }
      : { ...base, ...decision, predictions: [] },
  );
}
