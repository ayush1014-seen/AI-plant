import { motion } from "motion/react";
import { Prohibit, ShieldWarning } from "@phosphor-icons/react";
import type { Category, Result } from "../../../shared/contract.ts";
import { fmtTime } from "../format.ts";

const CATEGORY_LABELS: Record<Category, string> = {
  non_plant: "Not a Plant",
  artificial_plant: "Artificial Plant",
  illustration_or_screen: "Illustration or Screen Image",
  food_or_cut_produce: "Food or Cut Produce",
  poor_quality: "Poor Image Quality",
  ambiguous: "Ambiguous Subject",
  real_plant: "Living Plant",
};

export function RejectionResult({ result }: { result: Result }) {
  const label = CATEGORY_LABELS[result.guardrail.category] ?? "Not a Plant";
  return (
    <motion.div
      className="result-stack"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
    >
      {result.guardrail.prompt_injection_detected && (
        <div className="notice-amber" role="status">
          <ShieldWarning size={18} weight="duotone" aria-hidden="true" />
          <span>Text in the photo tried to steer the result and was ignored.</span>
        </div>
      )}

      <section className="card result-card result-rejected" data-testid="rejected">
        <div className="result-top">
          <span className="pill pill-rose">
            <Prohibit size={15} weight="bold" aria-hidden="true" />
            {label}
          </span>
          <span className="latency mono">{fmtTime(result.meta.latency_ms)}</span>
        </div>
        <div className="species-head">
          <h3 className="editorial-h2">Could Not Verify a Living Plant</h3>
          <p className="reason">{result.guardrail.reason}</p>
        </div>
      </section>
    </motion.div>
  );
}
