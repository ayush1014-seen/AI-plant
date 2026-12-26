import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { loadPrompts } from "./prompts/index.ts";
import { createProvider } from "./providers/index.ts";

const config = loadConfig();
const app = await buildApp(
  { config, provider: createProvider(config), prompts: loadPrompts(config.PROMPT_VERSION) },
  { level: config.LOG_LEVEL },
);

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void app.close());
await app.listen({ host: config.HOST, port: config.PORT });
