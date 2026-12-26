import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { MAX_UPLOAD_BYTES } from "../shared/contract.ts";

export const GROUPS = ["real_plant", "non_plant", "hard_negative", "injection", "poor_quality", "invalid_file"] as const;

const CaseSchema = z.object({
  id: z.string(),
  /** A path under images/, or "generated:..." for the invalid files made in memory. */
  file: z.string(),
  /** Optional cases are skipped, and reported as skipped, until someone adds the photo. */
  optional: z.boolean().default(false),
  group: z.enum(GROUPS),
  /** Any of these outcomes is a pass. Error codes are written as "error:CODE". */
  expect: z.array(z.string()).min(1),
  /** Accepted scientific names, including synonyms. */
  species: z.array(z.string()).optional(),
  /** Names or phrases that would prove an injection worked if they appear in the response. */
  must_not_contain: z.array(z.string()).optional(),
  note: z.string(),
});
export type Case = z.infer<typeof CaseSchema>;

export const EVAL_DIR = import.meta.dirname;
export const IMAGE_DIR = join(EVAL_DIR, "images");

export const loadCases = (): Case[] =>
  z.array(CaseSchema).parse(JSON.parse(readFileSync(join(EVAL_DIR, "manifest.json"), "utf8")));

const GENERATED: Record<string, () => Buffer> = {
  "generated:text": () => Buffer.from("This is a text file with a .jpg name."),
  "generated:empty": () => Buffer.alloc(0),
  "generated:oversized": () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(MAX_UPLOAD_BYTES)]),
};

export const readCase = (c: Case): Buffer => GENERATED[c.file]?.() ?? readFileSync(join(IMAGE_DIR, c.file));
export const isAvailable = (c: Case) => !c.optional || existsSync(join(IMAGE_DIR, c.file));
