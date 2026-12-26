import type { z } from "zod";
import type { Usage } from "../pricing.ts";

export interface VisionRequest {
  model: string;
  system: string;
  user: string;
  image: { data: Buffer; mediaType: "image/jpeg" };
  /** The reply must be JSON matching this schema. The caller validates it again. */
  schema: z.ZodType;
  schemaName: string;
  maxOutputTokens: number;
  signal: AbortSignal;
}

export interface VisionReply {
  text: string;
  /** `incomplete`: the reply was cut off or the provider could not meet the schema. */
  outcome: "complete" | "refused" | "incomplete";
  /** The model that actually answered, used for logging and cost. */
  model: string;
  usage: Usage;
}

/**
 * The only thing the pipeline knows about an AI vendor. Implementations own timeouts and
 * retries for transient failures, and throw AppError for everything that remains.
 */
export interface VisionProvider {
  readonly name: string;
  generate(request: VisionRequest): Promise<VisionReply>;
}
