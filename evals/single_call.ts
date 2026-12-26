import type { Result } from "../shared/contract.ts";
import { finish, type PipelineDeps, stopped, thresholds, type Trace } from "../server/pipeline/index.ts";
import { decideGate, decidePrecheck, decideSpecies } from "../server/pipeline/policy.ts";
import { precheck } from "../server/pipeline/precheck.ts";
import { CombinedOutputSchema } from "../server/pipeline/schemas.ts";
import { generateStructured } from "../server/pipeline/structured.ts";
import { readPrompt } from "../server/prompts/index.ts";

/** Comparison only: the same pre-checks and policy, but one strong-model call instead of two stages. */
export async function classifySingleCall(file: Buffer, deps: PipelineDeps, trace: Trace): Promise<Result> {
  const { config, provider, prompts } = deps;
  const checked = await precheck(file);
  if (!checked.ok) return stopped(decidePrecheck(checked.issue), trace);

  trace.models.classifier = config.CLASSIFIER_MODEL;
  const { data } = await generateStructured(
    provider,
    {
      model: config.CLASSIFIER_MODEL,
      system: readPrompt(prompts.version, "single"),
      user: "Check this photo and identify the plant if there is one.",
      image: { data: checked.classifyImage, mediaType: "image/jpeg" },
      schema: CombinedOutputSchema,
      schemaName: "plant_combined",
      maxOutputTokens: 10_000,
      signal: AbortSignal.timeout(config.REQUEST_DEADLINE_MS),
    },
    trace.meter,
  );
  const decision = decideGate(data.gate, thresholds(config));
  if (decision.next === "stop") return stopped(decision, trace);
  return finish(decideSpecies(data.species, data.gate, thresholds(config)), decision.guardrail, trace);
}
