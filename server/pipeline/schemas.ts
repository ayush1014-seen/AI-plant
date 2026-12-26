import { z } from "zod";
import { CategorySchema } from "../../shared/contract.ts";

/** What the models must return. Validated locally even when the provider enforces a schema. */

const confidence = z.number().min(0).max(1);
const shortText = z.string().trim().min(1).max(400);

export const GateOutputSchema = z.object({
  main_subject: shortText,
  prompt_injection_detected: z.boolean(),
  injected_text: z.string().max(2000).nullable(),
  category: CategorySchema,
  is_plant: z.boolean(),
  confidence,
  reason: shortText,
});
export type GateOutput = z.infer<typeof GateOutputSchema>;

export const PHOTO_ISSUES = ["none", "blurry", "dark", "distant", "occluded", "missing_key_parts", "look_alikes"] as const;

export const CandidateSchema = z.object({
  visible_features: z.array(shortText).max(8),
  common_name: z.string().trim().min(1).max(100),
  scientific_name: z.string().trim().min(1).max(120),
  family: z.string().trim().max(60).nullable(),
  confidence,
});
export type Candidate = z.infer<typeof CandidateSchema>;

export const SpeciesOutputSchema = z.object({
  observed_features: z.array(shortText).max(12),
  can_identify: z.boolean(),
  photo_issue: z.enum(PHOTO_ISSUES),
  candidates: z.array(CandidateSchema).max(3),
});
export type SpeciesOutput = z.infer<typeof SpeciesOutputSchema>;

/** Used only by the single-call comparison in evals. */
export const CombinedOutputSchema = z.object({ gate: GateOutputSchema, species: SpeciesOutputSchema });
