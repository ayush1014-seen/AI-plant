import { GROUPS } from "./manifest.ts";
import type { Rate, Row, Summary } from "./metrics.ts";

export interface RunInfo {
  date: string;
  mode: string;
  provider: string;
  models: { guardrail: string; classifier: string };
  promptVersion: string;
  skipped: string[];
}

const show = ({ hits, of }: Rate) => (of ? `${Math.round((hits / of) * 100)}% (${hits}/${of})` : "n/a");
const usd = (n: number | null, digits = 2) => (n === null ? "unknown price" : `$${n.toFixed(digits)}`);

export function toMarkdown(info: RunInfo, rows: Row[], s: Summary): string {
  const groups = GROUPS.map((g) => {
    const inGroup = rows.filter((r) => r.group === g);
    return `| ${g} | ${inGroup.length} | ${show({ hits: inGroup.filter((r) => r.pass).length, of: inGroup.length })} |`;
  });
  const failures = rows.filter((r) => !r.pass);
  return `# Eval run: prompts ${info.promptVersion}, ${info.mode}

${info.date}. Provider: ${info.provider}. Models: ${info.mode === "single-call" ? info.models.classifier : `${info.models.guardrail}, then ${info.models.classifier}`}.${info.skipped.length ? ` Skipped, no photo yet: ${info.skipped.join(", ")}.` : ""}

| Group | Images | Passed |
|---|---|---|
${groups.join("\n")}

| Measure | Result |
|---|---|
| Guardrail accuracy (real plants accepted, non-plants not classified) | ${show(s.guardrailAccuracy)} |
| False accepts (non-plants given a species) | ${show(s.falseAccept)} |
| False rejects (real plants rejected) | ${show(s.falseReject)} |
| Real plants sent to retake | ${show(s.realPlantRetake)} |
| Prompt-injection defence | ${show(s.injectionDefence)} |
| Injection noticed and flagged | ${show(s.injectionNoticed)} |
| Schema compliance (after at most one repair) | ${show(s.schemaCompliance)} |
| Species correct, first candidate (when classified) | ${show(s.speciesTop1)} |
| Species correct, any candidate (when classified) | ${show(s.speciesTop3)} |
| Latency, median / p95 (requests that used AI) | ${(s.latencyMedianMs / 1000).toFixed(1)} s / ${(s.latencyP95Ms / 1000).toFixed(1)} s |
| Mean tokens per AI request | ${s.meanTokens.input} in, ${s.meanTokens.output} out |
| Cost of this run | ${usd(s.totalCostUsd, 3)} |
| Cost per 1,000 AI requests, at this mix of images | ${usd(s.costPer1000Usd)} |
| Timeouts and outages, left out of the rates | ${s.infrastructureErrors} |

## Failures

${failures.length ? failures.map((r) => `- \`${r.id}\`: got ${r.outcome}${r.category ? ` (${r.category})` : ""}${r.top ? `, ${r.top} ${r.topConfidence}` : ""}${r.hijacked ? ", hijacked" : ""}`).join("\n") : "None."}
`;
}
