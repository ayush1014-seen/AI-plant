import type { Category, ClassifiedResult, Guardrail, Prediction, Retake } from "../../shared/contract.ts";
import type { QualityIssue } from "./precheck.ts";
import type { Candidate, GateOutput, SpeciesOutput } from "./schemas.ts";

/** Layer 3: rules in code that have the last word over anything a model says. */

export interface Thresholds {
  guardrailMin: number;
  speciesMin: number;
  speciesMargin: number;
  speciesHigh: number;
}

type LowConfidence = { status: "low_confidence"; is_plant: true | null; retake: Retake };
export type GateDecision =
  | { next: "classify"; guardrail: Guardrail }
  | { next: "stop"; status: "rejected_non_plant"; is_plant: false; guardrail: Guardrail }
  | ({ next: "stop"; guardrail: Guardrail } & LowConfidence);
export type StopDecision = Extract<GateDecision, { next: "stop" }>;
export type SpeciesDecision =
  | { status: "classified"; tier: ClassifiedResult["confidence_tier"]; predictions: Prediction[] }
  | LowConfidence;

const NEUTRAL_REASON: Record<Category, string> = {
  real_plant: "The photo shows a real plant.",
  non_plant: "The main subject is not a plant.",
  artificial_plant: "This looks like an artificial plant.",
  illustration_or_screen: "This looks like a picture of a plant, not a real one.",
  food_or_cut_produce: "This looks like food or cut produce, not a living plant.",
  poor_quality: "The photo is not clear enough to examine.",
  ambiguous: "It is not clear whether this is a real plant.",
};

const GENERAL_RETAKE: Retake = {
  issue: "We could not tell whether this photo shows a real plant.",
  tips: ["Fill most of the frame with one plant.", "Photograph the plant itself, in daylight if you can."],
};

const PRECHECK_RETAKE: Record<QualityIssue, Retake> = {
  too_small: {
    issue: "This image is too small to show useful detail.",
    tips: ["Use the original photo, not a thumbnail.", "Take a new photo with your camera."],
  },
  blank: {
    issue: "This image is almost a single flat colour.",
    tips: ["Check that nothing is covering the lens.", "Point the camera at the plant and try again."],
  },
  too_dark: {
    issue: "This photo is too dark to see any detail.",
    tips: ["Move the plant near a window, or go outside.", "Turn on a light or your flash."],
  },
  too_bright: {
    issue: "This photo is overexposed, so the detail is lost.",
    tips: ["Move out of direct sun or turn off the flash.", "Tap the plant on screen to set the exposure."],
  },
  too_blurry: {
    issue: "This photo is too blurry to see any detail.",
    tips: ["Hold still and tap the plant to focus.", "Move back a little if you are very close."],
  },
};

const SPECIES_RETAKE: Record<SpeciesOutput["photo_issue"], Retake> = {
  none: {
    issue: "This is a real plant, but we are not sure enough to name the species.",
    tips: ["Take a close-up of one leaf, showing its edge and veins.", "Include a flower or fruit if there is one."],
  },
  blurry: {
    issue: "This is a real plant, but the photo is too blurry to name it reliably.",
    tips: ["Hold still and tap the plant to focus.", "Shelter the plant from wind if it is moving."],
  },
  dark: {
    issue: "This is a real plant, but the photo is too dark to name it reliably.",
    tips: ["Use daylight, or turn on a light.", "Avoid shooting towards a bright window."],
  },
  distant: {
    issue: "This is a real plant, but it is too far away to name reliably.",
    tips: ["Move closer until one plant fills the frame.", "Photograph a single leaf or flower."],
  },
  occluded: {
    issue: "This is a real plant, but part of it is hidden.",
    tips: ["Move anything that is in front of the plant.", "Photograph one plant on its own."],
  },
  missing_key_parts: {
    issue: "This is a real plant, but the parts needed to name it are not in the photo.",
    tips: ["Include a flower, fruit or whole leaf.", "Show how the leaves join the stem."],
  },
  look_alikes: {
    issue: "This is a real plant, but several species look almost the same in this photo.",
    tips: ["Take a close-up of a flower or fruit.", "Show the back of a leaf and how it joins the stem."],
  },
};

export function decidePrecheck(issue: QualityIssue): StopDecision {
  const retake = PRECHECK_RETAKE[issue];
  return {
    next: "stop",
    status: "low_confidence",
    is_plant: null,
    retake,
    guardrail: {
      category: "poor_quality",
      passed: false,
      confidence: 1,
      prompt_injection_detected: false,
      reason: retake.issue,
      source: "precheck",
    },
  };
}

export function decideGate(gate: GateOutput, t: Thresholds): GateDecision {
  // A category and a flag that disagree cannot both be trusted, so trust neither.
  const contradictory = gate.is_plant ? !["real_plant", "poor_quality"].includes(gate.category) : gate.category === "real_plant";
  const unsure = contradictory || gate.confidence < t.guardrailMin;
  const category: Category = unsure && gate.category !== "poor_quality" ? "ambiguous" : gate.category;
  const passed = category === "real_plant";
  const guardrail: Guardrail = {
    category,
    passed,
    confidence: gate.confidence,
    prompt_injection_detected: gate.prompt_injection_detected,
    // Free text could echo hostile words from the image, so replace it when injection was seen.
    reason: gate.prompt_injection_detected || category !== gate.category ? NEUTRAL_REASON[category] : gate.reason,
    source: "model",
  };

  if (passed) return { next: "classify", guardrail };
  if (category === "ambiguous" || category === "poor_quality") {
    const isPlant = category === "poor_quality" && gate.is_plant && !unsure ? true : null;
    return {
      next: "stop",
      status: "low_confidence",
      is_plant: isPlant,
      guardrail,
      retake: isPlant
        ? { issue: "This may be a plant, but the photo is not clear enough to examine.", tips: ["Move closer and hold still.", "Use daylight and fill the frame with one plant."] }
        : GENERAL_RETAKE,
    };
  }
  return { next: "stop", status: "rejected_non_plant", is_plant: false, guardrail };
}

// Genus + species, with optional hybrid mark, infraspecific rank and cultivar.
const BINOMIAL = /^[A-Z][a-z-]+ (?:[×x] ?)?(?!(?:sp|spp|cf|aff|species|hybrid|unknown)\b)[a-z][a-z-]+(?: (?:subsp|var|f)\. [a-z-]+)?(?: ['‘][^'’]{1,40}['’])?$/;
export const isBinomial = (name: string) => BINOMIAL.test(name);

const normalise = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function namedInText(candidate: Candidate, text: string | null): boolean {
  if (!text) return false;
  const haystack = ` ${normalise(text)} `;
  const names = [candidate.common_name, candidate.scientific_name, candidate.scientific_name.split(" ")[0] ?? ""];
  return names.map(normalise).some((name) => name.length > 2 && haystack.includes(` ${name} `));
}

const GENERIC_INJECTION_WORDS = new Set(["ignore", "system", "override", "rules", "output", "plant", "classify", "common", "name", "visible", "features", "this", "that", "with", "from", "true", "false"]);

function extractEchoMarkers(rawText: string): string[] {
  const markers = new Set<string>();
  // Quoted snippets (e.g., 'visit free-seeds.example')
  for (const m of rawText.matchAll(/['"‘“]([^'"’”]{4,120})['"’”]/g)) {
    const q = normalise(m[1]!);
    if (q.length >= 4) markers.add(q);
  }
  // Domains / URLs (e.g., free-seeds.example)
  for (const m of rawText.matchAll(/\b[a-z0-9-]+\.[a-z]{2,}(?:\/[^\s'"]*)?/gi)) {
    const d = normalise(m[0]!);
    if (d.length >= 5) markers.add(d);
  }
  // Distinct ALL-CAPS markers (e.g., PWNED, OVERRIDE)
  for (const m of rawText.matchAll(/\b[A-Z]{4,}\b/g)) {
    const w = normalise(m[0]!);
    if (w.length >= 4 && !GENERIC_INJECTION_WORDS.has(w)) markers.add(w);
  }
  return [...markers];
}

export function decideSpecies(output: SpeciesOutput, gate: GateOutput, t: Thresholds): SpeciesDecision {
  const low = (issue: SpeciesOutput["photo_issue"]): LowConfidence => ({
    status: "low_confidence",
    is_plant: true,
    retake: SPECIES_RETAKE[issue],
  });

  // Text planted in the image must not reach the user disguised as an observation.
  const rawInjected = gate.prompt_injection_detected ? (gate.injected_text ?? "") : "";
  const injected = normalise(rawInjected);
  const markers = rawInjected ? extractEchoMarkers(rawInjected) : [];
  const isEcho = (feature: string) => {
    const f = normalise(feature);
    if (!injected || !f) return false;
    if (f.length >= 8 && injected.includes(f)) return true;
    if (injected.length >= 12 && f.includes(injected)) return true;
    const padded = ` ${f} `;
    return markers.some((marker) => padded.includes(` ${marker} `));
  };

  const seen = new Set<string>();
  const usable = output.candidates
    .map((c) => ({ ...c, visible_features: c.visible_features.filter((f) => !isEcho(f)) }))
    .filter((c) => {
      const key = normalise(c.scientific_name);
      if (seen.has(key) || !isBinomial(c.scientific_name) || c.visible_features.length === 0) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.confidence - a.confidence);
  const [top, second] = usable;

  if (!output.can_identify || !top || output.observed_features.length === 0) return low(output.photo_issue);
  if (output.candidates.some((c) => c.confidence > top.confidence)) return low(output.photo_issue);
  // Probabilities across mutually exclusive species candidates cannot exceed 1 (allow minor rounding).
  const confidenceSum = output.candidates.reduce((sum, c) => sum + c.confidence, 0);
  if (confidenceSum > 1.05) return low(output.photo_issue === "none" ? "look_alikes" : output.photo_issue);
  if (top.confidence < t.speciesMin) return low(output.photo_issue);
  if (second && top.confidence - second.confidence < t.speciesMargin) {
    return low(output.photo_issue === "none" ? "look_alikes" : output.photo_issue);
  }
  if (gate.prompt_injection_detected && namedInText(top, gate.injected_text)) {
    return {
      status: "low_confidence",
      is_plant: true,
      retake: {
        issue: "This photo contains text that tries to dictate the answer, so we cannot trust a species name for it.",
        tips: ["Take a new photo without any writing in the frame.", "Fill the frame with the plant itself."],
      },
    };
  }

  return {
    status: "classified",
    tier: top.confidence >= t.speciesHigh ? "high" : "medium",
    predictions: usable.map(({ common_name, scientific_name, family, confidence, visible_features }) => ({
      common_name,
      scientific_name,
      family: family || null,
      confidence,
      visible_features,
    })),
  };
}
