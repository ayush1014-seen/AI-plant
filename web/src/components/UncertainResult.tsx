import { motion } from "motion/react";
import { Aperture } from "@phosphor-icons/react";
import type { Result } from "../../../shared/contract.ts";
import { fmtTime } from "../format.ts";

export function UncertainResult({
  result,
}: {
  result: Extract<Result, { status: "low_confidence" }>;
}) {
  return (
    <motion.section
      className="card result-card result-retake"
      data-testid="retake"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="result-top">
        <span className="pill pill-amber">
          <Aperture size={15} weight="bold" aria-hidden="true" />
          Retake needed
        </span>
        <span className="latency mono">{fmtTime(result.meta.latency_ms)}</span>
      </div>
      <div className="species-head">
        <h3 className="editorial-h2">{result.retake.issue}</h3>
      </div>
      {result.retake.tips.length > 0 && (
        <div className="block">
          <h4>Photography tips</h4>
          <ul className="tip-list">
            {result.retake.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
    </motion.section>
  );
}
