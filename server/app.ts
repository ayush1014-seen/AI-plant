import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { type ErrorResponse, MAX_UPLOAD_BYTES } from "../shared/contract.ts";
import { AppError } from "./errors.ts";
import { classifyImage, newTrace, type PipelineDeps, type Trace } from "./pipeline/index.ts";

const WEB_ROOT = join(import.meta.dirname, "../web/dist");

const SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; font-src 'self' data:; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  "permissions-policy": "camera=(self), microphone=(), geolocation=()",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

export async function buildApp(deps: PipelineDeps, logger: boolean | object = false): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    logger,
    trustProxy: config.TRUST_PROXY,
    genReqId: () => `req_${randomBytes(6).toString("hex")}`,
  });

  app.addHook("onSend", async (_request, reply) => {
    reply.headers(SECURITY_HEADERS);
  });

  app.setErrorHandler((error, request, reply) => {
    const appError = toAppError(error);
    if (appError.status >= 500) request.log.error({ err: error, code: appError.code }, "request failed");
    const body: ErrorResponse = {
      request_id: request.id,
      error: { code: appError.code, message: appError.publicMessage, retryable: appError.retryable },
    };
    return reply.status(appError.status).send(body);
  });

  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 } });
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new AppError("RATE_LIMITED"),
  });

  // Reports local state only. It never contacts the AI provider, so it costs nothing.
  app.get("/health", async () => ({
    status: "ok",
    provider: deps.provider.name,
    models: { guardrail: config.GUARDRAIL_MODEL, classifier: config.CLASSIFIER_MODEL },
    prompt_version: deps.prompts.version,
    uptime_s: Math.round(process.uptime()),
  }));

  app.post(
    "/api/v1/classify",
    { config: { rateLimit: { max: config.RATE_LIMIT_MAX, timeWindow: config.RATE_LIMIT_WINDOW_MS } } },
    async (request) => {
      const trace = newTrace(request.id, deps);
      try {
        const part = request.isMultipart() ? await request.file() : undefined;
        if (!part || part.fieldname !== "image") throw new AppError("NO_FILE");
        const result = await classifyImage(await part.toBuffer(), deps, trace);
        logOutcome(request.log, trace, result.status, {
          category: result.guardrail.category,
          prompt_injection_detected: result.guardrail.prompt_injection_detected,
        });
        return result;
      } catch (error) {
        logOutcome(request.log, trace, `error:${toAppError(error).code}`);
        throw error;
      }
    },
  );

  if (!process.env.VERCEL && existsSync(WEB_ROOT)) {
    const { default: fastifyStatic } = await import("@fastify/static");
    await app.register(fastifyStatic, { root: WEB_ROOT });
  }
  return app;
}

function logOutcome(log: FastifyInstance["log"], trace: Trace, outcome: string, extra: object = {}) {
  log.info({ event: "classify", request_id: trace.requestId, outcome, ...extra, ...trace.meta() }, "classify");
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const { code, statusCode } = (error ?? {}) as { code?: string; statusCode?: number };
  if (code === "FST_REQ_FILE_TOO_LARGE" || statusCode === 413) return new AppError("FILE_TOO_LARGE");
  if (statusCode && statusCode >= 400 && statusCode < 500) return new AppError("NO_FILE", code);
  return new AppError("INTERNAL", undefined, { cause: error });
}
