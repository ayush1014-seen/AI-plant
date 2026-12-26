import sharp from "sharp";
import { MAX_UPLOAD_BYTES } from "../../shared/contract.ts";
import { AppError } from "../errors.ts";

const MAX_PIXELS = 60_000_000;
const MIN_SIDE = 160;
const GATE_SIDE = 1024;
const CLASSIFY_SIDE = 1536;

/** Deliberately strict only for unusable extremes; tuned after v1 eval caught mean=17 underexposed pass-through. */
const LIMITS = { blankStdev: 4, darkMean: 28, brightMean: 249, blurVariance: 2.5 };

export type QualityIssue = "too_small" | "blank" | "too_dark" | "too_bright" | "too_blurry";
export interface Metrics {
  mean: number;
  stdev: number;
  sharpness: number;
}
export type PrecheckResult =
  | { ok: false; issue: QualityIssue; metrics?: Metrics }
  | { ok: true; gateImage: Buffer; classifyImage: Buffer; metrics: Metrics };

/** Identifies the format from the file's leading bytes; names and MIME headers are ignored. */
export function sniffFormat(b: Buffer): "jpeg" | "png" | "webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

async function measure(image: Buffer): Promise<Metrics> {
  const { data, info } = await sharp(image)
    .resize(512, 512, { fit: "inside", withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const at = (x: number, y: number) => data[(y * w + x) * c]!;

  let sum = 0;
  let sumSq = 0;
  let lapSum = 0;
  let lapSq = 0;
  let lapN = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = at(x, y);
      sum += v;
      sumSq += v * v;
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const lap = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) - 4 * v;
        lapSum += lap;
        lapSq += lap * lap;
        lapN++;
      }
    }
  }
  const n = w * h;
  const mean = sum / n;
  return {
    mean,
    stdev: Math.sqrt(Math.max(0, sumSq / n - mean * mean)),
    sharpness: lapN ? lapSq / lapN - (lapSum / lapN) ** 2 : 0,
  };
}

/** Layer 1. Throws AppError for invalid files; returns an issue for valid but unusable photos. */
export async function precheck(file: Buffer): Promise<PrecheckResult> {
  if (file.length === 0) throw new AppError("EMPTY_FILE");
  if (file.length > MAX_UPLOAD_BYTES) throw new AppError("FILE_TOO_LARGE");
  if (!sniffFormat(file)) throw new AppError("UNSUPPORTED_TYPE");

  let width: number;
  let height: number;
  let normalised: Buffer;
  try {
    const meta = await sharp(file).metadata();
    if (!meta.width || !meta.height) throw new AppError("CORRUPT_IMAGE", "missing image dimensions");
    width = meta.width;
    height = meta.height;
    if (width * height > MAX_PIXELS) throw new AppError("FILE_TOO_LARGE", `${width}x${height}`);
    // Fully decodes the file, applies the EXIF rotation, then drops all metadata on re-encode.
    normalised = await sharp(file, { failOn: "error", limitInputPixels: MAX_PIXELS })
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize(CLASSIFY_SIDE, CLASSIFY_SIDE, { fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("CORRUPT_IMAGE", undefined, { cause: error });
  }

  if (Math.min(width, height) < MIN_SIDE) return { ok: false, issue: "too_small" };

  const metrics = await measure(normalised);
  if (metrics.mean < LIMITS.darkMean) return { ok: false, issue: "too_dark", metrics };
  if (metrics.mean > LIMITS.brightMean) return { ok: false, issue: "too_bright", metrics };
  if (metrics.stdev < LIMITS.blankStdev) return { ok: false, issue: "blank", metrics };
  if (metrics.sharpness < LIMITS.blurVariance) return { ok: false, issue: "too_blurry", metrics };

  const gateImage = await sharp(normalised)
    .resize(GATE_SIDE, GATE_SIDE, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  return { ok: true, gateImage, classifyImage: normalised, metrics };
}
