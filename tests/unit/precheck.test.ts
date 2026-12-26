import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { precheck, sniffFormat } from "../../server/pipeline/precheck.ts";
import { flat, goodJpeg, noise } from "../helpers.ts";

const code = (c: string) => expect.objectContaining({ code: c });

describe("invalid files", () => {
  it("rejects an empty file", () => expect(precheck(Buffer.alloc(0))).rejects.toEqual(code("EMPTY_FILE")));
  it("rejects text renamed to .jpg", () =>
    expect(precheck(Buffer.from("just some text, not a photo"))).rejects.toEqual(code("UNSUPPORTED_TYPE")));
  it("rejects a file over 10 MB", () =>
    expect(precheck(Buffer.alloc(10 * 1024 * 1024 + 1))).rejects.toEqual(code("FILE_TOO_LARGE")));
  it("rejects a truncated JPEG", async () => {
    const jpeg = await goodJpeg();
    await expect(precheck(jpeg.subarray(0, jpeg.length / 3))).rejects.toEqual(code("CORRUPT_IMAGE"));
  });
  it("rejects a real signature followed by junk", () =>
    expect(precheck(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("junk".repeat(50))]))).rejects.toEqual(
      code("CORRUPT_IMAGE"),
    ));
  it("rejects a small file that expands to too many pixels", async () => {
    const bomb = await flat(120, 9000, 7000).png().toBuffer();
    await expect(precheck(bomb)).rejects.toEqual(code("FILE_TOO_LARGE"));
  });
  it("rejects GIF", async () => {
    const gif = await noise(200, 200).gif().toBuffer();
    expect(sniffFormat(gif)).toBeNull();
  });
});

describe("unusable photos", () => {
  it.each([
    ["too_dark", () => flat(3)],
    ["too_bright", () => flat(254)],
    ["blank", () => flat(120)],
    ["too_small", () => noise(100, 100)],
    ["too_blurry", () => sharp({ create: { width: 640, height: 480, channels: 3, background: "#333" } }).composite([
      { input: Buffer.from('<svg width="640" height="480"><defs><linearGradient id="g"><stop offset="0" stop-color="#222"/><stop offset="1" stop-color="#ddd"/></linearGradient></defs><rect width="640" height="480" fill="url(#g)"/></svg>') },
    ])],
  ] as const)("flags %s", async (issue, make) => {
    expect(await precheck(await make().png().toBuffer())).toMatchObject({ ok: false, issue });
  });
});

describe("usable photos", () => {
  it.each(["jpeg", "png", "webp"] as const)("accepts %s", async (format) => {
    expect((await precheck(await noise().toFormat(format).toBuffer())).ok).toBe(true);
  });

  it("strips metadata, applies rotation and limits size", async () => {
    const input = await noise(2400, 1200)
      .withExif({ IFD0: { Copyright: "secret-owner" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(input).metadata()).orientation).toBe(6);
    const result = await precheck(input);
    if (!result.ok) throw new Error("expected a usable image");
    const gate = await sharp(result.gateImage).metadata();
    const classify = await sharp(result.classifyImage).metadata();
    expect([gate.width, gate.height]).toEqual([512, 1024]);
    expect([classify.width, classify.height]).toEqual([768, 1536]);
    expect(classify.exif).toBeUndefined();
    expect(classify.orientation).toBeUndefined();
  });
});
