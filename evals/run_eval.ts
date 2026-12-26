/**
 * Runs the golden set through the real pipeline and the configured AI provider. This costs money.
 *   npm run eval                          two-stage pipeline, prompts from PROMPT_VERSION
 *   npm run eval -- --prompts v2          another prompt version
 *   npm run eval -- --mode single-call    one combined call, for comparison
 *   npm run eval -- --only fern,mug       selected cases
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Result, ResultSchema } from "../shared/contract.ts";
import { loadConfig } from "../server/config.ts";
import { AppError } from "../server/errors.ts";
import { classifyImage, newTrace } from "../server/pipeline/index.ts";
import { loadPrompts } from "../server/prompts/index.ts";
import { createProvider } from "../server/providers/index.ts";
import { type Case, EVAL_DIR, isAvailable, loadCases, readCase } from "./manifest.ts";
import { type Row, score, summarise } from "./metrics.ts";
import { toMarkdown } from "./report.ts";
import { classifySingleCall } from "./single_call.ts";

const { values: args } = parseArgs({
  options: {
    prompts: { type: "string" },
    mode: { type: "string", default: "two-stage" },
    only: { type: "string" },
    concurrency: { type: "string", default: "4" },
    "delay-ms": { type: "string", default: "0" },
  },
});
if (args.mode !== "two-stage" && args.mode !== "single-call") throw new Error("--mode must be two-stage or single-call");
const delayMs = Math.max(0, Number(args["delay-ms"]) || 0);

const config = loadConfig();
const deps = { config, provider: createProvider(config), prompts: loadPrompts(args.prompts ?? config.PROMPT_VERSION) };
const run = args.mode === "single-call" ? classifySingleCall : classifyImage;
const only = args.only?.split(",");
const selected = loadCases().filter((c) => !only || only.includes(c.id));
const cases = selected.filter(isAvailable);
const skipped = selected.filter((c) => !isAvailable(c)).map((c) => c.id);
if (skipped.length) console.log(`Skipped, photo not added yet: ${skipped.join(", ")}`);
if (!cases.length) throw new Error("No matching cases");

async function evaluate(c: Case): Promise<Row> {
  const trace = newTrace(`eval_${c.id}`, deps);
  let result: Result | null = null;
  let outcome: string;
  try {
    result = ResultSchema.parse(await run(readCase(c), deps, trace));
    outcome = result.status;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    // Nothing else can work without credentials, so stop instead of recording misleading failures.
    if (error.code === "AI_NOT_CONFIGURED") throw new Error(`AI provider is not set up: ${error.message}`);
    outcome = `error:${error.code}`;
  }
  const row = score(c, outcome, result, trace.meta());
  console.log(`${row.pass ? "pass" : "FAIL"}  ${c.id.padEnd(24)} ${outcome.padEnd(22)} ${row.top ?? row.category ?? ""}`);
  return row;
}

const queue = [...cases];
const rows: Row[] = [];
async function worker() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    rows.push(await evaluate(next));
    if (delayMs > 0 && queue.length) await new Promise((r) => setTimeout(r, delayMs));
  }
}
try {
  await Promise.all(Array.from({ length: Math.max(1, Number(args.concurrency) || 1) }, worker));
} catch (error) {
  console.error(`\nEval stopped. ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
rows.sort((a, b) => cases.findIndex((c) => c.id === a.id) - cases.findIndex((c) => c.id === b.id));

const summary = summarise(rows);
const info = {
  date: new Date().toISOString(),
  mode: args.mode,
  provider: deps.provider.name,
  models: { guardrail: config.GUARDRAIL_MODEL, classifier: config.CLASSIFIER_MODEL },
  promptVersion: deps.prompts.version,
  skipped,
};
const markdown = toMarkdown(info, rows, summary);
console.log(`\n${markdown}`);

if (!only) {
  const base = join(EVAL_DIR, "results", `${info.date.slice(0, 16).replace(/[:T]/g, "-")}_${info.promptVersion}_${info.mode}`);
  mkdirSync(join(EVAL_DIR, "results"), { recursive: true });
  writeFileSync(`${base}.md`, markdown);
  writeFileSync(`${base}.json`, `${JSON.stringify({ info, summary, rows }, null, 2)}\n`);
  console.log(`Saved ${base}.md`);
}
