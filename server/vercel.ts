import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { loadPrompts } from "./prompts/index.ts";
import { createProvider } from "./providers/index.ts";

let appPromise: ReturnType<typeof buildApp> | null = null;

function getApp() {
  if (!appPromise) {
    const config = loadConfig(process.env);
    appPromise = buildApp({
      config,
      provider: createProvider(config),
      prompts: loadPrompts(config.PROMPT_VERSION),
    }).then(async (app) => {
      await app.ready();
      return app;
    });
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    app.server.emit("request", req, res);
  } catch (err) {
    console.error("Vercel handler init error:", err);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}
