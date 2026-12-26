import { motion } from "motion/react";
import { CheckCircle } from "@phosphor-icons/react";
import type { ClassifiedResult } from "../../../shared/contract.ts";
import { fmtTime } from "../format.ts";

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function PlantResult({ result }: { result: ClassifiedResult }) {
  const [top, ...others] = result.predictions;
  if (!top) return null;
  const score = Math.max(4, Math.round(top.confidence * 100));
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - score / 100);

  return (
    <motion.section
      className="card result-card"
      data-testid="classified"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="result-top">
        <span className="pill pill-emerald">
          <CheckCircle size={15} weight="fill" aria-hidden="true" />
          {result.confidence_tier === "high" ? "Strong match" : "Likely match"}
        </span>
        <span className="latency mono">{fmtTime(result.meta.latency_ms)}</span>
      </div>

      <div className="species-banner">
        <div className="species-head">
          <h3 className="editorial-h2">{top.common_name}</h3>
          <p className="latin">{top.scientific_name}</p>
        </div>

        <div className="ring-wrap" aria-label={`Confidence ${score}%`}>
          <svg className="ring-svg" viewBox="0 0 60 60" aria-hidden="true">
            <circle className="ring-track" cx="30" cy="30" r={radius} />
            <motion.circle
              className="ring-fill"
              cx="30"
              cy="30"
              r={radius}
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            />
          </svg>
          <span className="ring-val mono">{pct(top.confidence)}</span>
        </div>
      </div>

      <dl className="kv-strip kv-strip-3">
        <div>
          <dt>Botanical family</dt>
          <dd>{top.family ?? "Family information unavailable"}</dd>
        </div>
        <div>
          <dt>Confidence tier</dt>
          <dd>{result.confidence_tier === "high" ? "High" : "Medium"}</dd>
        </div>
        <div>
          <dt>Plant verification</dt>
          <dd className="mono">{pct(result.guardrail.confidence)}</dd>
        </div>
      </dl>

      {top.visible_features.length > 0 && (
        <div className="block">
          <h4>Observable features</h4>
          <ul className="trait-list">
            {top.visible_features.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </div>
      )}

      {others.length > 0 && (
        <div className="block">
          <h4>Alternative species candidates</h4>
          <ul className="runner-list">
            {others.map((p) => (
              <li key={p.scientific_name} className="runner-item">
                <div className="runner-head">
                  <span>
                    <strong>{p.common_name}</strong> <i>{p.scientific_name}</i>
                    {p.family ? <span className="runner-fam"> · {p.family}</span> : null}
                  </span>
                  <span className="mono muted">{pct(p.confidence)}</span>
                </div>
                {p.visible_features.length > 0 && (
                  <p className="runner-feats">{p.visible_features.join(" · ")}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </motion.section>
  );
}
