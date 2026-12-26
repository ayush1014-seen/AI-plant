# AI Plantx

A full-stack web application that lets users capture a live photo from their device camera or upload an image from their gallery, verifies whether the image shows a real, living plant through a 3-layer guardrail pipeline, and—only if it passes—identifies the plant species with structured output. It uses general-purpose vision models (`VisionProvider` adapter), not a ready-made plant identification API.

## System Architecture Flow

```mermaid
flowchart TD
  A["1. Client (Browser)<br/>Camera (getUserMedia) or Gallery Upload<br/>Format/size check + client compression<br/>POST /api/v1/classify (multipart/form-data)"] --> B["2. Layer 1: Deterministic Pre-Check<br/>Verify magic bytes (JPEG/PNG/WebP)<br/>Strip EXIF + rotate + resize (1024px / 1536px)<br/>Stop blank, dark, tiny, or blurry frames"]
  B -- "Invalid file" --> X["4xx JSON Error<br/>($0 AI cost)"]
  B -- "Unusable photo" --> L["low_confidence<br/>Retake tips ($0 AI cost)"]
  B -- "Usable image" --> C["3. Stage 1: AI Gatekeeper (Fast VLM)<br/>gemini-3.1-flash-lite<br/>Living plant vs hard negatives + prompt injection"]
  C -- "Non-plant / artificial / screen / food" --> R["rejected_non_plant<br/>predictions: []"]
  C -- "Unclear / poor quality" --> L
  C -- "real_plant" --> D["4. Stage 2: Species Classifier (Strong VLM)<br/>gemini-3.5-flash-lite<br/>1–3 candidates + binomial + visible_features"]
  D --> E["5. Layer 3: Post-Processing & Policy Gate<br/>Zod schema + repair pass<br/>Contradiction, binomial, margin & injection checks"]
  E -- "Below threshold / ambiguous" --> L
  E -- "Validated" --> K["classified<br/>1–3 species + telemetry meta"]
```

### Why Two Stages & Model Rationale

- **Stage 1 Gatekeeper (`gemini-3.1-flash-lite`)**: Very fast and low-cost vision model that runs on every accepted upload to filter out non-plants, artificial plants, screens/illustrations, food, and visual prompt injections before invoking Stage 2.
- **Stage 2 Classifier (`gemini-3.5-flash-lite`)**: Runs **only** when Stage 1 confirms a living plant. Separates species naming and observable trait extraction from the safety/authenticity gate so rejected inputs never enter the species-naming prompt.
- **Single-Call vs. Two-Stage Trade-off**: Measured across all 34 golden-set images (`EVALUATION.md`), both achieve **100% (34/34)** accuracy (`$1.01` vs `$0.95` per 1,000 requests on Lite models), while the two-stage pipeline isolates prompt-injection and non-plant decisions and scales cleanly when Stage 2 uses a larger, higher-cost VLM.

## Setup & Run Instructions

### 1. Configure Environment Variables
Copy `.env.example` to `.env` and add your Gemini API key (keys stay strictly server-side):

```bash
cp .env.example .env
```

Required / key settings in `.env` (all options documented in [`.env.example`](.env.example)):

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key_here
PROMPT_VERSION=v5
```

### 2. Run with Docker (Recommended)

```bash
docker compose up --build
```

Open `http://localhost:8787`.

### 3. Run Locally (Node.js 24+)

```bash
npm ci
npm run build
npm start
```

Open `http://127.0.0.1:8787`. For development with hot-reloading UI (`5173`) + API (`8787`):

```bash
npm run dev
```

*(Live browser camera requires `localhost` or HTTPS; on plain HTTP, the app falls back to the device camera input or gallery upload.)*

## API Endpoints

- `GET /health` — Returns local provider, active model names, prompt version (`v5`), and uptime without calling the AI provider (`$0` cost).
- `POST /api/v1/classify` — Accepts `multipart/form-data` with field `image` (`JPEG`, `PNG`, `WebP` up to `10 MB`) and returns `classified`, `rejected_non_plant`, or `low_confidence` per [`shared/contract.ts`](shared/contract.ts).

## Cost & Latency (`v5` Live Evaluation)

Measured from the full 34-case golden set against Gemini (`gemini-3.1-flash-lite` + `gemini-3.5-flash-lite`, `2,611` input / `168` output mean tokens):

| Metric | Measured (`v5`) |
|---|---|
| Full 34-case golden eval run | **$0.029** |
| Approximate cost per 100 images | **~$0.10** |
| Estimated cost per 1,000 AI requests | **$1.01** |
| Median / p95 latency (AI requests) | **2.1 s / 6.8 s** |

## Tests & Evaluation

| Command | What it runs | Uses paid AI |
|---|---|---|
| `npm run typecheck` | TypeScript typecheck across `web/`, `server/`, `shared/`, `evals/` | No |
| `npm test` | 81 Vitest unit tests (pre-checks, policy, schemas, providers, API) | No |
| `npm run test:e2e` | 36 Playwright E2E tests (desktop & mobile) | No |
| `npm run eval -- --concurrency 1 --delay-ms 4500` | Full 34-case live evaluation against configured AI provider | **Yes** |
| `npm run eval -- --mode single-call --concurrency 1 --delay-ms 4500` | Single-call baseline comparison | **Yes** |

See [`EVALUATION.md`](EVALUATION.md) for the full metrics table and `v1 → v5` prompt iteration log.

## Demo Proof

- **Live App**: `https://ai-plant-five.vercel.app/`
- **Screen Recording**: [`docs/demo.webm`](docs/demo.webm) (live camera capture, `Peace Lily` classification, `plastic-plant` rejection, prompt-injection defense, and mobile responsive layout)
- **Screenshots**: [`docs/screenshots/`](docs/screenshots/) (`01-home-1440.png` through `05-mobile-390.png`)

## Project Folder Structure

```text
AI-plant/
├── api/
│   └── index.mjs                  # Vercel serverless entry point
├── docs/
│   ├── demo.webm                  # Live screen recording (camera, classification, rejection, mobile)
│   └── screenshots/               # 5 desktop & mobile UI screenshots
├── evals/
│   ├── images/                    # 34-case golden test set + sources/ + ATTRIBUTION.md
│   ├── results/                   # Live evaluation reports (v1–v5 & single-call)
│   ├── make_images.ts             # Generates derived test images
│   ├── manifest.json / .ts        # Evaluation test manifest
│   ├── metrics.ts                 # Guardrail, species, latency, and cost metrics
│   ├── report.ts                  # Markdown report formatter
│   ├── run_eval.ts                # Two-stage evaluation runner
│   └── single_call.ts             # Single-call baseline runner
├── server/
│   ├── pipeline/                  # Pre-checks, Zod schemas, structured repair, policy & orchestrator
│   ├── prompts/                   # Versioned prompt files (v1/ through v5/)
│   ├── providers/                 # VisionProvider interface & Gemini/OpenAI-compatible adapter
│   ├── app.ts                     # Fastify routes (/health, /api/v1/classify) & CSP headers
│   ├── build-vercel.mjs           # Bundles server for Vercel
│   ├── config.ts                  # Environment config & thresholds
│   ├── errors.ts                  # Typed API errors
│   ├── index.ts                   # Local server entry point
│   ├── pricing.ts                 # Token cost tracking
│   └── vercel.ts                  # Vercel Fastify adapter
├── shared/
│   └── contract.ts                # Shared Zod API contract & TypeScript types
├── tests/
│   ├── e2e/app.spec.ts            # 36 Playwright E2E tests (desktop & mobile)
│   ├── unit/                      # 81 Vitest unit tests (api, evals, policy, precheck, providers)
│   └── helpers.ts                 # Test fixtures & mocks
├── web/
│   ├── public/botanical/          # Hero specimen image
│   ├── src/
│   │   ├── components/            # CameraCapture, Header, Footer, HeroSection, ImageUploader,
│   │   │                          # ImagePreview, ProcessingStatus, PlantResult, RejectionResult,
│   │   │                          # UncertainResult, ErrorState
│   │   ├── api.ts                 # Frontend API client
│   │   ├── App.tsx                # Application state & layout
│   │   ├── ErrorBoundary.tsx      # React error boundary
│   │   ├── format.ts              # Formatting helpers
│   │   ├── image.ts               # Client-side validation & downscaling
│   │   ├── main.tsx               # React entry point
│   │   ├── styles.css             # Botanical editorial stylesheet
│   │   └── zod-jitless.ts         # CSP-safe Zod configuration
│   ├── index.html
│   └── vite.config.ts
├── .dockerignore
├── .env.example                   # Environment variable template
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── EVALUATION.md                  # Live eval metrics & v1 → v5 prompt iteration log
├── package.json
├── package-lock.json
├── playwright.config.ts
├── README.md
├── tsconfig.json
├── vercel.json
└── vitest.config.ts
```

## Known Limitations

- **Look-alike species**: Closely related species that require micro-details (petal underside, stipules, or bark) not visible in a single photo can still be confused if the model over-estimates confidence.
- **Hyper-realistic artificial plants**: High-end silk or preserved plants shot from a distance without visible seams or artificial potting media can occasionally appear organic.
- **Model confidence**: Returned confidence scores are self-reported model estimates rather than calibrated probabilities.
- **Visual prompt injection**: Gatekeeper rejection of non-plants is deterministic/semantic, but catching injected species names on real plants relies on the gatekeeper spotting and copying the overlaid text.
- **Per-process rate limiting**: `@fastify/rate-limit` stores counters in memory per server process rather than a shared store.

## What I Would Build Next for Scale

- **Larger calibrated eval set**: Expand beyond 34 cases with real-world field photos to calibrate confidence thresholds empirically.
- **Distributed rate limiting & caching**: Move rate limits and image-hash response caching to Redis, plus add per-day spend caps.
- **Local taxonomy verification**: Cross-check returned binomials and synonyms against a static local botanical catalog (e.g., GBIF/WFO JSON) after VLM classification.
- **Guided multi-photo capture**: Prompt for a second close-up (flower or leaf underside) when top-2 candidate confidence margins are close.
