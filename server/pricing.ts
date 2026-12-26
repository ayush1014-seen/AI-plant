import { z } from "zod";

interface ModelPrice {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** USD per million tokens. Check against the provider's price page before relying on it. */
const PRICES: Record<string, ModelPrice> = {
  // Google Gemini (paid tier, <= 200K context)
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cacheRead: 0.03 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3-flash": { input: 0.5, output: 3 },
  "gemini-3.1-pro-preview": { input: 2, output: 12 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4, cacheRead: 0.01 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5, cacheRead: 0.03 },
  "gemini-2.5-pro": { input: 1.25, output: 10 },
};
const OverridesSchema = z.record(
  z.string(),
  z.object({
    input: z.number().nonnegative(),
    output: z.number().nonnegative(),
    cacheRead: z.number().nonnegative().optional(),
    cacheWrite: z.number().nonnegative().optional(),
  }),
);

export interface Usage {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** Adds up tokens and cost over every AI call in one request, including failed attempts. */
export class Meter {
  readonly tokens: { input: number; output: number } = { input: 0, output: 0 };
  private cost: number | null = 0;
  private readonly prices: Record<string, ModelPrice>;

  constructor(overridesJson?: string) {
    this.prices = overridesJson ? { ...PRICES, ...OverridesSchema.parse(JSON.parse(overridesJson)) } : PRICES;
  }

  add(model: string, usage: Usage) {
    const cacheRead = usage.cacheRead ?? 0;
    const cacheWrite = usage.cacheWrite ?? 0;
    this.tokens.input += usage.input + cacheRead + cacheWrite;
    this.tokens.output += usage.output;
    const price = this.prices[model];
    if (!price || this.cost === null) {
      this.cost = null;
      return;
    }
    const readRate = price.cacheRead ?? price.input;
    const writeRate = price.cacheWrite ?? price.input;
    this.cost +=
      (usage.input * price.input + cacheRead * readRate + cacheWrite * writeRate + usage.output * price.output) / 1e6;
  }

  get costUsd(): number | null {
    return this.cost === null ? null : Number(this.cost.toFixed(6));
  }
}
