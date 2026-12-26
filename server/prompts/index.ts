import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Prompts {
  version: string;
  gatekeeper: string;
  classifier: string;
}

export function readPrompt(version: string, name: string): string {
  const local = join(import.meta.dirname, version, `${name}.md`);
  const path = existsSync(local) ? local : join(process.cwd(), "server", "prompts", version, `${name}.md`);
  return readFileSync(path, "utf8").trim();
}

export function loadPrompts(version: string): Prompts {
  return {
    version,
    gatekeeper: readPrompt(version, "gatekeeper"),
    classifier: readPrompt(version, "classifier"),
  };
}
