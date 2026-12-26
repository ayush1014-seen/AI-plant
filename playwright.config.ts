import { defineConfig, devices } from "@playwright/test";

const fakeCamera = { launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } };

export default defineConfig({
  testDir: "tests/e2e",
  workers: 2,
  use: { baseURL: "http://127.0.0.1:8799", channel: "chrome" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", ...fakeCamera } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome", ...fakeCamera } },
  ],
  webServer: {
    command: "node server/index.ts",
    url: "http://127.0.0.1:8799/health",
    env: { PORT: "8799", GEMINI_API_KEY: "not-used-in-ui-tests", LOG_LEVEL: "warn" },
  },
});
