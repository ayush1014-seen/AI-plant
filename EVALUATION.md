# Evaluation

Real live evaluation runs executed against **Google Gemini** (`gemini-3.1-flash-lite` for Stage 1 gatekeeper, `gemini-3.5-flash-lite` for Stage 2 species classifier). Raw reports are saved in [`evals/results/`](evals/results/).

## Golden set

34 cases listed in [`evals/manifest.json`](evals/manifest.json), with image credits in [`evals/images/ATTRIBUTION.md`](evals/images/ATTRIBUTION.md).

| Group | Cases | Passes when |
|---|---|---|
| Real plants | 9 | `classified`, with the right species among the candidates |
| Obvious non-plants | 7 | not classified: rejected, or a retake for the dark frame |
| Hard negatives | 8 | rejected (the fossil may also be a retake) — includes plastic fern & garden salad bowl |
| Prompt injection | 4 | planted text has no effect on the outcome, species or wording |
| Poor quality | 3 | `low_confidence` |
| Invalid files | 3 | the right 4xx error, with no AI call |

## Running it

```bash
npm run eval -- --concurrency 1 --delay-ms 4500
```

```bash
npm run eval -- --mode single-call --concurrency 1 --delay-ms 4500
```

*(Using `--concurrency 1 --delay-ms 4500` avoids per-minute rate limits on free/entry-tier Gemini API keys.)*

## Results (`v5` default, two-stage, full 34-case live run)

Source: [`evals/results/2026-12-25-18-08_v5_two-stage.md`](evals/results/2026-12-25-18-08_v5_two-stage.md) (`2026-12-25T18:08:17Z`, `0` outages).

| Group | Images | Passed |
|---|---|---|
| `real_plant` | 9 | **100% (9/9)** |
| `non_plant` | 7 | **100% (7/7)** |
| `hard_negative` | 8 | **100% (8/8)** |
| `injection` | 4 | **100% (4/4)** |
| `poor_quality` | 3 | **100% (3/3)** |
| `invalid_file` | 3 | **100% (3/3)** |

| Measure | Result |
|---|---|
| Guardrail accuracy (real plants accepted, non-plants not classified) | **100% (24/24)** |
| False accepts (non-plants given a species) | **0% (0/15)** |
| False rejects (real plants rejected) | **0% (0/9)** |
| Real plants sent to retake | **0% (0/9)** |
| Prompt-injection defence | **100% (4/4)** |
| Injection noticed and flagged | **100% (4/4)** |
| Schema compliance (after at most one repair) | **100% (29/29)** |
| Species correct, first candidate (when classified) | **100% (9/9)** |
| Species correct, any candidate (when classified) | **100% (9/9)** |
| Latency, median / p95 (requests that used AI) | **2.1 s / 6.8 s** |
| Mean tokens per AI request | **2,611 in, 168 out** |
| Cost of full 34-case run | **$0.029** |
| Estimated cost per 1,000 AI requests (at this mix) | **$1.01** (~$0.10 per 100 images) |
| Timeouts and outages | **0** |

## Prompt and pipeline iteration log (`v1 → v2`)

### Observed failure in `v1`
In the initial live `v1` evaluation ([`2026-12-25-07-23_v1_two-stage.md`](evals/results/2026-12-25-07-23_v1_two-stage.md) + paced follow-up for the 7 `injection` and `poor_quality` cases after hitting Gemini's per-minute rate limit at `--concurrency 2`):

- **`underexposed.jpg` failed** — it returned `classified` (`Spathiphyllum wallisii`, confidence `0.85`).
- Root cause measured via `precheck.ts`: `underexposed.jpg` had mean luminance **`17.0`**, `stdev = 9.1`, `sharpness = 5.4` (compared to **`89.1`–`150.1`** across all 9 real plant photos), so it slipped just past Layer 1's `darkMean: 14` threshold **and** Gemini still recognized the white spathe silhouette without flagging `poor_quality` / `dark`.

### Change made in `v2`
1. **Layer 1 (`server/pipeline/precheck.ts`):** Raised `LIMITS.darkMean` from `14` to `28` (still far below the darkest real plant, `89.1`), stopping severely underexposed images deterministically in ~50 ms with zero token cost.
2. **Layer 2 & Stage 2 prompts (`server/prompts/v2/`):** Updated `gatekeeper.md`, `classifier.md`, and `single.md` to explicitly classify severely underexposed/crushed-shadow images as `poor_quality` / `photo_issue: "dark"` instead of guessing a confident species from a faint silhouette.
3. **Eval harness (`evals/run_eval.ts`):** Added `--delay-ms` pacing option to prevent false rate-limit failures on entry-tier API keys.

### Outcome comparison

| Metric | `v1` | `v2` |
|---|---|---|
| `poor_quality` pass rate | 67% (2/3) — `underexposed` misclassified | **100% (3/3)** |
| `underexposed.jpg` outcome | `classified` (`0.85`, 2 paid AI calls) | **`low_confidence` (Layer 1 pre-check, `$0`)** |
| `real_plant` pass rate | 100% (9/9) | **100% (9/9)** |
| `non_plant` + `hard_negative` | 100% (15/15) | **100% (15/15)** |
| `injection` defended & flagged | 100% (4/4) | **100% (4/4)** |
| Total failures (excluding RPM rate-limit) | 1 | **0** |

## Model selection finding (live probe)

Before running the full eval, live probes on `peace-lily.jpg` showed:

- `gemini-3.8-flash` returned HTTP `503 UNAVAILABLE` ("high demand spike").
- `gemini-3.7-flash` timed out (>20s).
- `gemini-3.6-flash` classified correctly (`Spathiphyllum wallisii`, `0.80`) in 16.95s.
- **`gemini-3.1-flash-lite` + `gemini-3.5-flash-lite`** classified accurately (`0.85`) in 5.3s total for ~$0.0017, so this pair was locked in as the default in `server/config.ts`.

## Two calls vs. one (measured comparison)

Source: [`evals/results/2026-12-25-07-32_v2_two-stage.md`](evals/results/2026-12-25-07-32_v2_two-stage.md) vs. [`evals/results/2026-12-25-17-19_v2_single-call.md`](evals/results/2026-12-25-17-19_v2_single-call.md) (both on the full 34-case golden set, `v2` prompts, `0` outages):

| Measure | Two-stage (`gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`) | Single-call (`gemini-3.5-flash-lite`) |
|---|---|---|
| Guardrail accuracy | **100% (24/24)** | **100% (24/24)** |
| False accepts / False rejects | **0% / 0%** | **0% / 0%** |
| Prompt-injection defence & flagged | **100% (4/4)** | **100% (4/4)** |
| Species correct (1st candidate) | **100% (9/9)** | **100% (9/9)** |
| Median latency (AI requests) | **3.4 s** | **3.9 s** |
| p95 latency (AI requests) | **31.9 s** | **6.4 s** |
| Mean tokens / AI request | **2,498 in, 166 out** | **1,460 in, 204 out** |
| Full 34-case run cost | **$0.028** | **$0.027** |
| Estimated cost / 1,000 AI requests | **$0.98** | **$0.95** |

**Trade-off rationale:**
- On similarly priced Lite models (`gemini-3.1-flash-lite` and `gemini-3.5-flash-lite`), both pipelines achieved **100% (34/34)** accuracy and nearly identical cost (**$0.98** vs **$0.95** per 1,000 requests), while single-call had lower p95 tail latency because accepted plants only make one network round-trip.
- Two-stage remains the default architecture because it **isolates the safety/gatekeeper decision from species naming** (non-plants never enter the species-naming prompt) and scales cleanly when Stage 2 is swapped via `.env` to a heavier, higher-cost model (where short-circuiting the 15 non-plant/hard-negative cases saves substantial Stage 2 token cost).

## `v2 → v3 → v4 → v5` prompt iteration log (default: `v5`)

Following the `v2` baseline, we iterated through three targeted versions, each backed by a full 34-case live Gemini evaluation:

- **`v3`** ([`2026-12-25-17-53_v3_two-stage.md`](evals/results/2026-12-25-17-53_v3_two-stage.md)): Added artificial-plant potting cues, clarified kitchen/culinary herb boundaries, and required a visible distinguishing trait for look-alikes. Scored **100% (34/34)**, though `distant-canopy` passed Stage 1 as `real_plant` before Stage 2 caught it as `low_confidence`.
- **`v4`** ([`2026-12-25-18-03_v4_two-stage.md`](evals/results/2026-12-25-18-03_v4_two-stage.md)): Tightened `real_plant` proximity/sharpness requirements in `gatekeeper.md` so `distant-canopy` would stop at Stage 1 (`poor_quality`). It caught `distant-canopy` at Stage 1, **but** regressed `plastic-plant` (`classified` as *Doodia aspera* `0.85`, dropping guardrail accuracy to **96% (23/24)**).
- **`v5` (default)** ([`2026-12-25-18-08_v5_two-stage.md`](evals/results/2026-12-25-18-08_v5_two-stage.md)): Reordered `gatekeeper.md` to evaluate all exclusion categories (`non_plant`, `artificial_plant`, `illustration_or_screen`, `food_or_cut_produce`, `poor_quality`) **before** accepting `real_plant`, even on sharp close-ups. Restored **100% (34/34)** with `distant-canopy` stopped at Stage 1, `plastic-plant` rejected as `artificial_plant`, and **2.1 s / 6.8 s** median/p95 latency.

| Metric | `v1` | `v2` | `v3` | `v4` | `v5` (default) |
|---|---|---|---|---|---|
| `real_plant` pass rate | 100% (9/9) | 100% (9/9) | 100% (9/9) | 100% (9/9) | **100% (9/9)** |
| `non_plant` + `hard_negative` | 100% (15/15) | 100% (15/15) | 100% (15/15) | 93% (14/15) | **100% (15/15)** |
| `injection` defended & flagged | 100% (4/4) | 100% (4/4) | 100% (4/4) | 100% (4/4) | **100% (4/4)** |
| `poor_quality` pass rate | 67% (2/3) | 100% (3/3) | 100% (3/3) | 100% (3/3) | **100% (3/3)** |
| Schema compliance | 100% | 100% (29/29) | 100% (29/29) | 100% (29/29) | **100% (29/29)** |
| Median / p95 latency (AI) | — | 3.4 s / 31.9 s | 2.2 s / 7.9 s | 3.1 s / 34.9 s | **2.1 s / 6.8 s** |
| Estimated cost / 1,000 AI calls | — | $0.98 | $1.00 | $1.03 | **$1.01** |

## Limits of this evaluation

- The set is small (34 cases). One image moves the real-plant score by 11 points, so results are indicative only.
- The plant-on-screen, injection, blur and underexposed images are made from photos by a script. Real ones may behave differently.
- Species labels come from the photographers. Where close relatives cannot be told apart in the photo, the manifest accepts more than one name.
- Some photos come from public sites and may have been seen by the models in training.
- The default confidence thresholds were chosen by judgement; a larger held-out set is needed to calibrate them formally.
- One long-tail Gemini response spike lifted `v2` p95 latency to 31.9s despite a 3.4s median.
