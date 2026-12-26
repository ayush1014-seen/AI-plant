import type { Config } from "../config.ts";
import { OpenAICompatibleProvider } from "./openai-compatible.ts";
import type { VisionProvider } from "./types.ts";

export function createProvider(config: Config): VisionProvider {
  const common = { timeoutMs: config.AI_CALL_TIMEOUT_MS, maxRetries: config.AI_MAX_RETRIES };
  switch (config.AI_PROVIDER) {
    case "gemini":
      return new OpenAICompatibleProvider({
        ...common,
        name: "gemini",
        baseUrl: config.GEMINI_BASE_URL,
        apiKey: config.GEMINI_API_KEY,
      });
    case "openai_compatible":
      return new OpenAICompatibleProvider({
        ...common,
        baseUrl: config.OPENAI_COMPATIBLE_BASE_URL,
        apiKey: config.OPENAI_COMPATIBLE_API_KEY,
      });
  }
}
