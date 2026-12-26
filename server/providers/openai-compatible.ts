import OpenAI from "openai";
import { z } from "zod";
import { AppError } from "../errors.ts";
import type { VisionProvider, VisionReply, VisionRequest } from "./types.ts";

export interface OpenAICompatibleOptions {
  /** Provider label reported in /health and telemetry (e.g., "gemini", "openai_compatible"). */
  name?: string;
  baseUrl: string;
  apiKey?: string | undefined;
  timeoutMs: number;
  maxRetries: number;
  fetch?: typeof fetch;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"]);

/** Works with any server that speaks the Chat Completions format: Gemini, OpenAI, OpenRouter, Ollama, vLLM. */
export class OpenAICompatibleProvider implements VisionProvider {
  readonly name: string;
  private readonly client: OpenAI;
  private readonly isOpenAI: boolean;
  private readonly missingRemoteKey: boolean;

  constructor(options: OpenAICompatibleOptions) {
    this.name = options.name ?? "openai_compatible";
    const parsedUrl = new URL(options.baseUrl);
    this.isOpenAI = parsedUrl.hostname === "api.openai.com";
    this.missingRemoteKey = !options.apiKey && !LOCAL_HOSTS.has(parsedUrl.hostname);
    this.client = new OpenAI({
      baseURL: options.baseUrl,
      // Local servers ignore the key, but the SDK requires a value.
      apiKey: options.apiKey ?? "not-set",
      timeout: options.timeoutMs,
      maxRetries: options.maxRetries,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }

  async generate(request: VisionRequest): Promise<VisionReply> {
    if (this.missingRemoteKey) {
      throw new AppError("AI_NOT_CONFIGURED", `Missing API key for provider "${this.name}"`);
    }
    try {
      const completion = await this.client.chat.completions.create(
        {
          model: request.model,
          ...(this.isOpenAI
            ? { max_completion_tokens: request.maxOutputTokens }
            : { max_tokens: request.maxOutputTokens }),
          response_format: {
            type: "json_schema",
            json_schema: { name: request.schemaName, strict: true, schema: toPortableSchema(request.schema) },
          },
          messages: [
            { role: "system", content: request.system },
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: `data:${request.image.mediaType};base64,${request.image.data.toString("base64")}` },
                },
                { type: "text", text: request.user },
              ],
            },
          ],
        },
        { signal: request.signal },
      );
      const choice = completion.choices[0];
      const refused = Boolean(choice?.message.refusal) || choice?.finish_reason === "content_filter";
      const promptTokens = completion.usage?.prompt_tokens ?? 0;
      const cachedTokens = completion.usage?.prompt_tokens_details?.cached_tokens ?? 0;
      return {
        text: choice?.message.content ?? "",
        outcome: refused ? "refused" : choice?.finish_reason === "stop" ? "complete" : "incomplete",
        model: completion.model || request.model,
        usage: {
          input: Math.max(0, promptTokens - cachedTokens),
          output: completion.usage?.completion_tokens ?? 0,
          cacheRead: cachedTokens,
        },
      };
    } catch (error) {
      throw toAppError(error, request.signal);
    }
  }
}

const UNSUPPORTED = new Set(["$schema", "minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems"]);

/** Drops bounds that some strict-mode servers reject. Our own validation still applies them. */
export function toPortableSchema(schema: z.ZodType): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node === null || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => !UNSUPPORTED.has(key))
        .map(([key, value]) => [key, strip(value)]),
    );
  };
  return strip(z.toJSONSchema(schema)) as Record<string, unknown>;
}

function toAppError(error: unknown, signal: AbortSignal): AppError {
  const options = { cause: error };
  const detail = error instanceof Error ? error.message : String(error);
  if (signal.aborted || error instanceof OpenAI.APIConnectionTimeoutError) return new AppError("AI_TIMEOUT", detail, options);
  if (error instanceof OpenAI.APIError && error.status && error.status >= 400 && error.status <= 404) {
    return new AppError("AI_NOT_CONFIGURED", detail, options);
  }
  return new AppError("AI_UNAVAILABLE", detail, options);
}
