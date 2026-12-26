import type { z } from "zod";
import { AppError } from "../errors.ts";
import type { Meter } from "../pricing.ts";
import type { VisionProvider, VisionRequest } from "../providers/types.ts";

const MAX_ATTEMPTS = 2;

/** Calls the model and returns validated data, allowing one repair attempt. Never returns raw text. */
export async function generateStructured<T>(
  provider: VisionProvider,
  request: Omit<VisionRequest, "schema"> & { schema: z.ZodType<T> },
  meter: Meter,
): Promise<{ data: T; model: string }> {
  let problem = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const user = problem
      ? `${request.user}\n\nA previous answer was rejected because it did not match the required format (${problem}). Answer again with only the JSON object.`
      : request.user;
    const reply = await provider.generate({ ...request, user });
    meter.add(reply.model, reply.usage);

    if (reply.outcome === "refused") throw new AppError("AI_REFUSED", `${reply.model} refused`);
    if (reply.outcome === "incomplete") {
      problem = "the answer was incomplete";
      continue;
    }
    const json = parseJson(reply.text);
    if (json === undefined) {
      problem = "it was not valid JSON";
      continue;
    }
    const result = request.schema.safeParse(json);
    if (result.success) return { data: result.data, model: reply.model };
    // Field paths and rule names only: the rejected values may hold text copied from the image.
    problem = result.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.code}`)
      .join("; ");
  }
  throw new AppError("AI_INVALID_OUTPUT", problem);
}

function parseJson(text: string): unknown {
  // Some local models wrap JSON in a code fence even when asked not to.
  const body = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}
