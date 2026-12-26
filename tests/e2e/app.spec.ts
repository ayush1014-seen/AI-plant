import { expect, type Page, test } from "@playwright/test";
import type { Result } from "../../shared/contract.ts";
import { flat, goodJpeg } from "../helpers.ts";

const meta = {
  models_used: { guardrail: "gemini-3.1-flash-lite", classifier: "gemini-3.5-flash-lite" },
  prompt_version: "v2",
  latency_ms: 1840,
  tokens: { input: 820, output: 145 },
  estimated_cost_usd: 0.0009,
};
const guardrail = {
  category: "real_plant",
  passed: true,
  confidence: 0.96,
  prompt_injection_detected: false,
  reason: "A living plant.",
  source: "model",
} as const;

const classified: Result = {
  request_id: "req_1",
  status: "classified",
  is_plant: true,
  confidence_tier: "high",
  guardrail,
  meta,
  predictions: [
    {
      common_name: "Peace Lily",
      scientific_name: "Spathiphyllum wallisii",
      family: "Araceae",
      confidence: 0.9,
      visible_features: ["White curved spathe around a pale spadix", "Glossy dark green oval leaves"],
    },
    {
      common_name: "Flamingo Flower",
      scientific_name: "Anthurium andraeanum",
      family: "Araceae",
      confidence: 0.06,
      visible_features: ["Similar spathe"],
    },
  ],
};

const stub = (page: Page, status: number, body: unknown) =>
  page.route("**/api/v1/classify", (route) => route.fulfill({ status, json: body }));

async function upload(page: Page, buffer: Buffer, mimeType = "image/jpeg") {
  await page.goto("/");
  await page.getByLabel("Photo file").setInputFiles({ name: "photo.jpg", mimeType, buffer });
}

test.afterEach(async ({ page }) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow, "no sideways scrolling").toBeLessThanOrEqual(0);
});

test("1 & 13. real living plant + multiple candidates", async ({ page }) => {
  await stub(page, 200, classified);
  await upload(page, await goodJpeg());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  const outcome = page.getByTestId("classified");
  for (const text of ["Peace Lily", "Spathiphyllum wallisii", "Araceae", "90%", "96%", "Glossy dark green oval leaves", "Alternative species candidates", "Flamingo Flower"]) {
    await expect(outcome).toContainText(text);
  }
});

test("camera: capture, retake, identify", async ({ page }) => {
  await stub(page, 200, classified);
  await page.goto("/");
  await page.getByRole("button", { name: "Take a Photo" }).click();
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await page.getByRole("button", { name: "Retake" }).click();
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await page.getByRole("button", { name: "Identify Plant" }).click();
  await expect(page.getByTestId("classified")).toContainText("Peace Lily");
});

test("camera: prefers the rear camera and releases it", async ({ page }) => {
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await original(c);
      Object.assign(window, { constraints: c, stream });
      return stream;
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Take a Photo" }).click();
  await expect(page.getByRole("button", { name: "Take photo", exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as any).constraints.video.facingMode)).toEqual({ ideal: "environment" });
  await page.getByRole("button", { name: "Switch to front camera" }).click();
  await expect(page.getByRole("button", { name: "Switch to rear camera" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).constraints.video.facingMode)).toEqual({ ideal: "user" });
  await expect(page.getByRole("button", { name: "Take photo", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await page.evaluate(() => (window as any).stream.getTracks().every((t: MediaStreamTrack) => t.readyState === "ended"))).toBe(true);
});

for (const [name, message] of [["NotAllowedError", "blocked"], ["NotFoundError", "No camera"]] as const) {
  test(`camera problem: ${name}`, async ({ page }) => {
    await page.addInitScript((n) => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("x", n));
    }, name);
    await page.goto("/");
    await page.getByRole("button", { name: "Take a Photo" }).click();
    await expect(page.getByRole("alert")).toContainText(message);
    await expect(page.getByRole("button", { name: "Choose a photo" })).toBeVisible();
  });
}

test("camera problem: page is not HTTPS", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "isSecureContext", { value: false }));
  await page.goto("/");
  await page.getByRole("button", { name: "Take a Photo" }).click();
  await expect(page.getByRole("alert")).toContainText("HTTPS");
  await expect(page.getByText("Open camera app")).toBeVisible();
});

for (const [category, label, reason] of [
  ["artificial_plant", "Artificial Plant", "Molded seams and a uniform sheen."],
  ["non_plant", "Not a Plant", "A person standing outdoors."],
  ["illustration_or_screen", "Illustration or Screen Image", "Printed botanical drawing."],
  ["food_or_cut_produce", "Food or Cut Produce", "Chopped lettuce in a bowl."],
] as const) {
  test(`2-5 & 15. rejection (${category}) shows no species and flags injection`, async ({ page }) => {
    await stub(page, 200, {
      request_id: "req_rej",
      status: "rejected_non_plant",
      is_plant: false,
      predictions: [],
      meta,
      guardrail: { ...guardrail, category, passed: false, prompt_injection_detected: true, reason },
    });
    await upload(page, await goodJpeg());
    await page.getByRole("button", { name: "Identify Plant" }).click();
    const rejectedCard = page.getByTestId("rejected");
    await expect(rejectedCard).toContainText(label);
    await expect(rejectedCard).toContainText(reason);
    await expect(page.getByText("tried to steer the result")).toBeVisible();
    await expect(page.getByTestId("classified")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Try Another Image" })).toBeVisible();
  });
}

test("6 & 14. blurry or low confidence plant shows retake state", async ({ page }) => {
  await stub(page, 200, {
    request_id: "req_low",
    status: "low_confidence",
    is_plant: true,
    predictions: [],
    meta,
    guardrail: { ...guardrail, category: "poor_quality", passed: true, confidence: 0.88 },
    retake: {
      issue: "Leaves are blurred by camera motion.",
      tips: ["Hold steady and tap to focus on a single leaf.", "Move into brighter natural light."],
    },
  });
  await upload(page, await goodJpeg());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  const retake = page.getByTestId("retake");
  await expect(retake).toContainText("Leaves are blurred");
  await expect(retake.getByRole("listitem")).toHaveCount(2);
});

test("7. real server: a dark photo asks for a retake", async ({ page }) => {
  await upload(page, await flat(2).jpeg().toBuffer());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  await expect(page.getByTestId("retake")).toContainText("too dark");
  await expect(page.getByTestId("retake").getByRole("listitem")).toHaveCount(2);
});

test("8. real server: text disguised as a photo gets a clear error", async ({ page }) => {
  await upload(page, Buffer.from("not really a photo"));
  await page.getByRole("button", { name: "Identify Plant" }).click();
  await expect(page.getByTestId("failed")).toContainText("not a JPEG, PNG or WebP");
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("9. oversized image error (413)", async ({ page }) => {
  await stub(page, 413, {
    request_id: "req_big",
    error: { code: "FILE_TOO_LARGE", message: "Image exceeds the 10 MB limit.", retryable: false },
  });
  await upload(page, await goodJpeg());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  await expect(page.getByTestId("failed")).toContainText("10 MB");
});

test("10. a temporary timeout (504) can be retried", async ({ page }) => {
  await stub(page, 504, {
    request_id: "req_3",
    error: { code: "AI_TIMEOUT", message: "The AI service took too long to answer. Try again.", retryable: true },
  });
  await upload(page, await goodJpeg());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  await expect(page.getByTestId("failed")).toContainText("too long");
  await page.unroute("**/api/v1/classify");
  await stub(page, 200, classified);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("classified")).toBeVisible();
});

test("11 & 12. malformed response or empty predictions shows safe error", async ({ page }) => {
  await stub(page, 200, { ...classified, predictions: [] });
  await upload(page, await goodJpeg());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  await expect(page.getByTestId("failed")).toContainText("could not read");
});

test("missing family shows fallback and empty features section is omitted", async ({ page }) => {
  await stub(page, 200, {
    ...classified,
    predictions: [
      {
        common_name: "Fern",
        scientific_name: "Nephrolepis exaltata",
        family: null,
        confidence: 0.78,
        visible_features: [],
      },
    ],
  });
  await upload(page, await goodJpeg());
  await page.getByRole("button", { name: "Identify Plant" }).click();
  const outcome = page.getByTestId("classified");
  await expect(outcome).toContainText("Family information unavailable");
  await expect(outcome.getByText("Observable features")).toHaveCount(0);
});

test("the browser blocks wrong file types and drops work", async ({ page }) => {
  await upload(page, Buffer.from("GIF89a"), "image/gif");
  await expect(page.getByRole("alert")).toContainText("JPEG, PNG or WebP");
  const base64 = (await goodJpeg()).toString("base64");
  const data = await page.evaluateHandle((b64) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "leaf.jpg", { type: "image/jpeg" }));
    return transfer;
  }, base64);
  await page.dispatchEvent(".page", "drop", { dataTransfer: data });
  await expect(page.getByRole("button", { name: "Identify Plant" })).toBeVisible();
});
