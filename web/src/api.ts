import { ErrorResponseSchema, type Result, ResultSchema } from "../../shared/contract.ts";
import { shrink } from "./image.ts";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export class ApiError extends Error {
  readonly retryable: boolean;
  readonly requestId: string | undefined;
  constructor(message: string, retryable: boolean, requestId?: string) {
    super(message);
    this.retryable = retryable;
    this.requestId = requestId;
  }
}

const UNREADABLE = "The server sent an answer we could not read. Try again.";

export async function classify(photo: Blob, signal: AbortSignal): Promise<Result> {
  const form = new FormData();
  form.append("image", await shrink(photo), "photo");

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/v1/classify`, { method: "POST", body: form, signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError("Could not reach the server. Check your connection and try again.", true);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ErrorResponseSchema.safeParse(body);
    if (!parsed.success) throw new ApiError("The server is not responding properly. Try again shortly.", true);
    throw new ApiError(parsed.data.error.message, parsed.data.error.retryable, parsed.data.request_id);
  }
  const result = ResultSchema.safeParse(body);
  if (!result.success) throw new ApiError(UNREADABLE, true);
  return result.data;
}
