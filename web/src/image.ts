import { ACCEPTED_MIME, MAX_UPLOAD_BYTES } from "../../shared/contract.ts";

const MAX_SIDE = 2048;

const ACCEPTED_EXT = /\.(?:jpe?g|png|webp)$/i;

/** Quick feedback only. The server repeats every check on the real bytes. */
export function validateFile(file: File): string | null {
  if (file.size === 0) return "This file is empty. Choose a different photo.";
  const mimeOk = (ACCEPTED_MIME as readonly string[]).includes(file.type);
  const extFallback = file.type === "" && ACCEPTED_EXT.test(file.name);
  if (!mimeOk && !extFallback) return "Choose a JPEG, PNG or WebP image.";
  if (file.size > MAX_UPLOAD_BYTES) return "This photo is over 10 MB. Choose a smaller one.";
  return null;
}

/** Shrinks very large photos before upload. Sends the original if the browser cannot do it. */
export async function shrink(file: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = MAX_SIDE / Math.max(bitmap.width, bitmap.height);
    if (scale >= 1) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await toJpeg(canvas);
  } catch {
    return file;
  }
}

export const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the image"))), "image/jpeg", 0.9),
  );
