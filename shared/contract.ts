import { z } from "zod";

/** Limits and formats enforced on both the client and the server. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export const CATEGORIES = [
  "real_plant",
  "non_plant",
  "artificial_plant",
  "illustration_or_screen",
  "food_or_cut_produce",
  "poor_quality",
  "ambiguous",
] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const TierSchema = z.enum(["high", "medium"]);

const PredictionSchema = z.object({
  common_name: z.string(),
  scientific_name: z.string(),
  family: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  visible_features: z.array(z.string()),
});
export type Prediction = z.infer<typeof PredictionSchema>;

const GuardrailSchema = z.object({
  category: CategorySchema,
  passed: z.boolean(),
  confidence: z.number().min(0).max(1),
  prompt_injection_detected: z.boolean(),
  reason: z.string(),
  /** Which layer decided: the deterministic pre-check or the AI gatekeeper. */
  source: z.enum(["precheck", "model"]),
});
export type Guardrail = z.infer<typeof GuardrailSchema>;

const MetaSchema = z.object({
  models_used: z.object({ guardrail: z.string().optional(), classifier: z.string().optional() }),
  prompt_version: z.string(),
  latency_ms: z.number(),
  tokens: z.object({ input: z.number(), output: z.number() }),
  /** null when the price of a configured model is unknown. */
  estimated_cost_usd: z.number().nullable(),
});
export type Meta = z.infer<typeof MetaSchema>;

const RetakeSchema = z.object({ issue: z.string(), tips: z.array(z.string()).min(1) });
export type Retake = z.infer<typeof RetakeSchema>;

const base = { request_id: z.string(), guardrail: GuardrailSchema, meta: MetaSchema };

export const ClassifiedSchema = z.object({
  ...base,
  status: z.literal("classified"),
  is_plant: z.literal(true),
  confidence_tier: TierSchema,
  predictions: z.array(PredictionSchema).min(1).max(3),
});
export const RejectedSchema = z.object({
  ...base,
  status: z.literal("rejected_non_plant"),
  is_plant: z.literal(false),
  predictions: z.array(z.never()),
});
export const LowConfidenceSchema = z.object({
  ...base,
  status: z.literal("low_confidence"),
  /** null when we could not tell whether the subject is a plant. */
  is_plant: z.literal(true).nullable(),
  predictions: z.array(z.never()),
  retake: RetakeSchema,
});

/** The union makes "rejected, but with a species" unrepresentable. */
export const ResultSchema = z.discriminatedUnion("status", [
  ClassifiedSchema,
  RejectedSchema,
  LowConfidenceSchema,
]);
export type Result = z.infer<typeof ResultSchema>;
export type ClassifiedResult = z.infer<typeof ClassifiedSchema>;

export const ErrorResponseSchema = z.object({
  request_id: z.string(),
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
