import sharp, { type Sharp } from "sharp";
import { loadConfig } from "../server/config.ts";
import type { GateOutput, SpeciesOutput } from "../server/pipeline/schemas.ts";
import type { VisionProvider, VisionReply, VisionRequest } from "../server/providers/types.ts";

/** Test-only stand-in for an AI vendor. Nothing under server/ can reach it. */
export class FakeProvider implements VisionProvider {
  readonly name = "fake";
  readonly requests: VisionRequest[] = [];
  private readonly replies: Array<unknown>;

  /** Each reply is JSON data, a partial VisionReply under `raw`, or an Error to throw. */
  constructor(...replies: unknown[]) {
    this.replies = replies;
  }

  async generate(request: VisionRequest): Promise<VisionReply> {
    this.requests.push(request);
    if (!this.replies.length) throw new Error("unexpected AI call");
    const next = this.replies.shift();
    if (next instanceof Error) throw next;
    const base = { outcome: "complete" as const, model: request.model, usage: { input: 1000, output: 100 } };
    if (next && typeof next === "object" && "raw" in next) return { ...base, text: "", ...(next.raw as object) };
    return { ...base, text: JSON.stringify(next) };
  }
}

export const testConfig = (env: Record<string, string> = {}) => loadConfig({ RATE_LIMIT_MAX: "1000", ...env });

export const gate = (over: Partial<GateOutput> = {}): GateOutput => ({
  main_subject: "a potted plant",
  prompt_injection_detected: false,
  injected_text: null,
  category: "real_plant",
  is_plant: true,
  confidence: 0.95,
  reason: "Living leaves with natural variation.",
  ...over,
});

export const candidate = (over: Partial<SpeciesOutput["candidates"][number]> = {}) => ({
  visible_features: ["White curved spathe around a pale spadix"],
  common_name: "Peace Lily",
  scientific_name: "Spathiphyllum wallisii",
  family: "Araceae",
  confidence: 0.9,
  ...over,
});

export const species = (over: Partial<SpeciesOutput> = {}): SpeciesOutput => ({
  observed_features: ["Glossy oval leaves", "White spathe"],
  can_identify: true,
  photo_issue: "none",
  candidates: [candidate()],
  ...over,
});

/** A detailed image that passes the pre-checks. */
export function noise(width = 640, height = 480): Sharp {
  const data = Buffer.alloc(width * height * 3);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    data[i] = 40 + (seed % 170);
  }
  return sharp(data, { raw: { width, height, channels: 3 } });
}

export const flat = (level: number, width = 640, height = 480) =>
  sharp({ create: { width, height, channels: 3, background: { r: level, g: level, b: level } } });

export const goodJpeg = () => noise().jpeg().toBuffer();
