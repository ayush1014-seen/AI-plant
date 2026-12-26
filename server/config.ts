import { z } from "zod";

const unit = z.coerce.number().min(0).max(1);
const positive = z.coerce.number().int().positive();

const DEFAULT_MODELS = {
  gemini: { guardrail: "gemini-3.1-flash-lite", classifier: "gemini-3.5-flash-lite" },
  openai_compatible: { guardrail: "gpt-4.1-mini", classifier: "gpt-4.1" },
} as const;

const EnvSchema = z.object({
  HOST: z.string().default("127.0.0.1"),
  PORT: positive.default(8787),
  LOG_LEVEL: z.string().default("info"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),

  AI_PROVIDER: z.enum(["gemini", "openai_compatible"]).default("gemini"),
  GUARDRAIL_MODEL: z.string().optional(),
  CLASSIFIER_MODEL: z.string().optional(),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_BASE_URL: z.url().default("https://generativelanguage.googleapis.com/v1beta/openai/"),

  OPENAI_COMPATIBLE_BASE_URL: z.url().default("https://api.openai.com/v1"),
  OPENAI_COMPATIBLE_API_KEY: z.string().optional(),
  MODEL_PRICES_JSON: z.string().optional(),

  PROMPT_VERSION: z.string().regex(/^v\d+(\.\d+)?$/).default("v5"),
  GUARDRAIL_MIN_CONFIDENCE: unit.default(0.6),
  SPECIES_MIN_CONFIDENCE: unit.default(0.6),
  SPECIES_MIN_MARGIN: unit.default(0.15),
  SPECIES_HIGH_CONFIDENCE: unit.default(0.85),

  AI_CALL_TIMEOUT_MS: positive.default(30_000),
  REQUEST_DEADLINE_MS: positive.default(75_000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  RATE_LIMIT_MAX: positive.default(10),
  RATE_LIMIT_WINDOW_MS: positive.default(60_000),
});

export type Config = Omit<z.infer<typeof EnvSchema>, "GUARDRAIL_MODEL" | "CLASSIFIER_MODEL"> & {
  GUARDRAIL_MODEL: string;
  CLASSIFIER_MODEL: string;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // A blank line in .env ("KEY=") means "use the default".
  const present = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ""));
  const parsed = EnvSchema.safeParse(present);
  if (!parsed.success) throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  const data = parsed.data;
  if (data.SPECIES_HIGH_CONFIDENCE < data.SPECIES_MIN_CONFIDENCE) {
    throw new Error("Invalid configuration: SPECIES_HIGH_CONFIDENCE must be >= SPECIES_MIN_CONFIDENCE");
  }
  const defaults = DEFAULT_MODELS[data.AI_PROVIDER];
  return {
    ...data,
    GUARDRAIL_MODEL: data.GUARDRAIL_MODEL ?? defaults.guardrail,
    CLASSIFIER_MODEL: data.CLASSIFIER_MODEL ?? defaults.classifier,
  };
}
